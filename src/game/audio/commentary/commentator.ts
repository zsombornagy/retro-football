import { Rng } from '../../../engine/rng';
import { Speaker, type Line, type Mood } from '../../../engine/speech';
import { audio } from '../../../engine/audio';
import type { MatchEvent } from '../../sim/events';
import type { Match } from '../../sim/match';
import type { Player, Team } from '../../sim/player';
import { Decks } from './decks';
import { JOKES, LINES, MINUTE_CALLS, type LineKey } from './lines';

/**
 * Two commentators. They call the play (who's on the ball, passes, shots,
 * crosses, saves), react to goals with the score situation, keep an eye on the
 * clock, and fill quiet moments with chat and jokes. Big moments are split
 * into several lines shared between the two voices.
 *
 * Every kind of line is dealt from a shuffled deck (decks.ts), so nothing
 * comes round again until the rest have been used. The script is in lines.ts.
 */

/** Clear voices, best first: a lead (British where possible) and a co-commentator. */
const LEAD = [
  'Daniel', 'Arthur', 'Oliver', 'Google UK English Male', 'Microsoft Ryan', 'Microsoft George', 'Microsoft Guy',
  'Microsoft Andrew', 'Microsoft Brian', 'Microsoft Christopher', 'Microsoft David', 'Microsoft Mark', 'Alex', 'Aaron', 'Tom',
];
const CO = [
  'Samantha', 'Karen', 'Serena', 'Moira', 'Tessa', 'Google UK English Female', 'Google US English', 'Microsoft Sonia',
  'Microsoft Libby', 'Microsoft Aria', 'Microsoft Jenny', 'Microsoft Emma', 'Microsoft Ava', 'Microsoft Hazel', 'Microsoft Susan', 'Microsoft Zira',
];

/** Seconds of quiet before the commentators fill it. */
const QUIET = 5.5;

/**
 * How long (ms) each kind of call stays worth saying when it can't start at
 * once. Play-by-play goes stale in a moment; set pieces and chat can wait.
 * Anything not listed gets the speaker's default (1.5 s).
 */
const MAX_AGE: Partial<Record<LineKey, number>> = {
  possess: 600, pass: 700, longPass: 800, through: 600, cross: 800, chance: 700,
  shot: 600, longShot: 700, header: 700, tackle: 900, catchIt: 1000, save: 1000,
  miss: 1200, over: 1200, post: 1200,
  throwin: 1500, goalkick: 1500, corner: 2500, retake: 2000, restartAfterGoal: 2500,
};

/** Match seconds before the same player is named again in routine play-by-play. */
const NAME_COOLDOWN = 6;
/** Match seconds before the same chat topic comes up again (the sponsor rests longer). */
const TOPIC_COOLDOWN = 60;
const SPONSOR_COOLDOWN = 150;

/** Routine calls: named players count towards the name cooldown, and may leave the name out. */
const ROUTINE: ReadonlySet<LineKey> = new Set(['possess', 'pass', 'longPass', 'tackle', 'catchIt', 'throwin', 'goalkick']);

/** Who and what a line is about. */
interface About {
  team?: Team;
  player?: Player;
  other?: Player;
}

/** "OLD MILL UNITED" -> "Old Mill United", so voices don't spell names out letter by letter. */
function spoken(name: string): string {
  return name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function aboutOf(e: MatchEvent): About {
  const player = 'player' in e ? e.player : undefined;
  const other = 'other' in e ? e.other : undefined;
  const team = 'team' in e ? e.team : player?.team;
  return { team, player, other };
}

class Commentator {
  readonly speaker = new Speaker([LEAD, CO]);
  private rng = new Rng();
  private decks = new Decks(this.rng);
  private match: Match | null = null;
  private unsubscribe: (() => void) | null = null;
  /** Quiet time in match seconds, for filler chat. */
  private quiet = 0;
  private lastMinute = -1;
  private possession: [number, number] = [0, 0];
  private possessionSaid = 0;
  private shots: [number, number] = [0, 0];
  private fillerCount = 0;
  /** Match seconds of commentary so far, for cooldowns. */
  private time = 0;
  /** When each player was last named, and each chat topic last used. */
  private named = new Map<Player, number>();
  private topics = new Map<LineKey, number>();

  constructor() {
    // Safari can pause other audio while speaking: start it again afterwards.
    this.speaker.onLineEnd = () => audio.resume();
  }

  get available(): boolean {
    return this.speaker.available;
  }

  /** The two voices in use, e.g. "DANIEL / SAMANTHA", or "" when not known yet. */
  get voices(): string {
    const short = (n: string) => n.replace(/^(Microsoft|Google)\s+/i, '').split(/[\s(-]/)[0].toUpperCase();
    const [a, b] = this.speaker.voiceNames;
    if (!a) return '';
    return a === b ? `${short(a)} (ONE VOICE)` : `${short(a)} / ${short(b)}`;
  }

  setEnabled(on: boolean): void {
    this.speaker.enabled = on;
    if (!on) this.speaker.stop();
  }

  setMuted(m: boolean): void {
    this.speaker.muted = m;
    if (m) this.speaker.stop();
  }

  stop(): void {
    this.speaker.stop();
  }

  /** Starts commentating on a match: listens to its events and says hello. */
  attach(m: Match): void {
    this.unsubscribe?.();
    this.match = m;
    this.unsubscribe = m.on((e) => this.event(m, e));
    this.possession = [0, 0];
    this.possessionSaid = 0;
    this.shots = [0, 0];
    this.lastMinute = -1;
    this.quiet = 0;
    this.fillerCount = 0;
    this.time = 0;
    this.named.clear();
    this.topics.clear();
    this.decks.reset();
    this.speak(
      [
        { text: this.line(m, 'welcome'), mood: 'excited', voice: 0 },
        { text: this.line(m, 'welcomeReply'), mood: 'calm', voice: 1 },
      ],
      3,
    );
  }

  detach(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.match = null;
    this.stop();
  }

  /** A quick sound check from both commentators (Options screen). */
  test(): void {
    this.speaker.speak(
      [
        { text: 'Commentary on. Testing, one, two.', mood: 'calm', voice: 0 },
        { text: 'And it is a goal!', mood: 'scream', voice: 1 },
      ],
      3,
    );
  }

  /**
   * What to show as a subtitle right now: the line being said, kept up long
   * enough to read even if the voice is quick (or the browser has no voices).
   */
  subtitle(): { text: string; voice: 0 | 1 } | null {
    const c = this.speaker.caption;
    if (!c || !this.match) return null;
    const now = performance.now();
    const readable = c.start + 700 + c.text.length * 45;
    if (c.end !== null && now > Math.max(c.end + 300, readable)) return null;
    return c;
  }

  /** Turns commentary debugging on or off: every decision goes to the browser console. */
  set debug(on: boolean) {
    this.speaker.log = on
      ? (msg) => console.debug(`[commentary ${this.match ? this.match.clockLabel() : '-'}] ${msg}`)
      : null;
  }

  /**
   * Speaks a sequence. Every line after the first is only said if it is still
   * true when its turn comes: no goal since, and for chat, no attack building.
   */
  private speak(lines: Line[], priority: number, chat = false): boolean {
    const m = this.match;
    if (m) {
      const goals = this.goals(m);
      for (const l of lines.slice(1)) {
        const own = l.valid;
        l.valid = () => this.goals(m) === goals && (!chat || !this.intense(m)) && (!own || own());
      }
    }
    const ok = this.speaker.speak(lines, priority, chat);
    if (ok) this.quiet = 0;
    // Any mention of the sponsor (the welcome, half time, chat) counts, so it isn't plugged twice running.
    if (ok && m && lines.some((l) => l.text.includes(m.sponsor.slogan.split('.')[0]))) this.topics.set('sponsorLine', this.time);
    return ok;
  }

  /** One line from the commentator whose turn it is. */
  private say(text: string, priority: number, mood: Mood = 'calm', maxAge?: number, chat = false): boolean {
    return this.speak([{ text, mood, voice: this.speaker.next, maxAge }], priority, chat);
  }

  private goals(m: Match): number {
    return m.teams[0].score + m.teams[1].score;
  }

  /**
   * An attack is on: the ball is in the final third of whoever has it (or
   * last touched it). No chat or jokes then, and any already going stop.
   */
  private intense(m: Match): boolean {
    if (m.phase !== 'play') return false;
    const b = m.ball;
    const t = b.owner?.team ?? b.lastTouch?.team;
    return !!t && t.depthOf(b.y) > 0.68;
  }

  /** Was this player named in the last few seconds? */
  private recentlyNamed(p: Player | undefined): boolean {
    return !!p && this.time - (this.named.get(p) ?? -Infinity) < NAME_COOLDOWN;
  }

  private markNamed(text: string, ...ps: Array<Player | undefined>): void {
    for (const p of ps) if (p && text.includes(spoken(p.name))) this.named.set(p, this.time);
  }

  private fill(m: Match, s: string, a: About = {}): string {
    const [home, away] = m.teams;
    const lead = home.score === away.score ? null : home.score > away.score ? home : away;
    const t = a.team ?? lead ?? home;
    return s
      .replace(/\{home\}/g, spoken(home.data.name))
      .replace(/\{away\}/g, spoken(away.data.name))
      .replace(/\{hs\}/g, home.score ? String(home.score) : 'nil')
      .replace(/\{as\}/g, away.score ? String(away.score) : 'nil')
      .replace(/\{team\}/g, spoken(t.data.name))
      .replace(/\{opp\}/g, spoken(m.other(t).data.name))
      .replace(/\{player\}/g, a.player ? spoken(a.player.name) : '')
      .replace(/\{other\}/g, a.other ? spoken(a.other.name) : '')
      .replace(/\{lead\}/g, lead ? spoken(lead.data.name) : '')
      .replace(/\{trail\}/g, lead ? spoken(m.other(lead).data.name) : '')
      .replace(/\{shots\}/g, String(this.shots[t.side]))
      .replace(/\{slogan\}/g, m.sponsor.slogan)
      .replace(/\{sponsor\}/g, m.sponsor.slogan.split('.')[0])
      .replace(/\{keeper\}/g, spoken(m.other(t).keeper.name));
  }

  /** A line of the given kind, never repeating until the others have been used. */
  private line(m: Match, key: LineKey, a: About = {}): string {
    const ok = (s: string) => (!!a.player || !s.includes('{player}')) && (!!a.other || !s.includes('{other}'));
    const s = this.decks.draw(key, LINES[key], ok);
    return s ? this.fill(m, s, a) : '';
  }

  /** Called every step: the clock, possession and filler chat. */
  tick(dt: number): void {
    const m = this.match;
    if (!m || (m.phase !== 'play' && m.phase !== 'restart')) return;
    this.time += dt;
    this.quiet += dt;
    const o = m.ball.owner;
    if (o) this.possession[o.team.side] += dt;

    // An attack is building: stop the chat and keep quiet until it's over.
    if (this.intense(m)) {
      this.speaker.interruptChat('attack building');
      return;
    }

    const min = m.minute();
    if (min !== this.lastMinute) {
      this.lastMinute = min;
      const calls = MINUTE_CALLS[min];
      if (calls) {
        const [home, away] = m.teams;
        const level = home.score === away.score;
        const late = min >= 85;
        const lines: Line[] = [{ text: this.fill(m, this.decks.draw(`min${min}`, calls) ?? ''), mood: late ? 'tense' : 'calm', voice: this.speaker.next }];
        if (late) lines.push({ text: this.line(m, level ? 'tightLate' : 'hangingOn'), mood: 'tense', voice: this.speaker.other() });
        else if (min >= 35) lines.push({ text: this.line(m, level ? 'tight' : 'leading'), mood: 'calm', voice: this.speaker.other() });
        this.speak(lines, 1, true);
        return;
      }
    }
    if (this.quiet > QUIET && m.phase === 'play') this.filler(m);
  }

  private filler(m: Match): void {
    this.fillerCount++;
    const [a, b] = this.possession;
    const total = a + b;
    if (total - this.possessionSaid > TOPIC_COOLDOWN && Math.max(a, b) / total > 0.58) {
      this.possessionSaid = total;
      this.say(this.line(m, 'possession', { team: m.teams[a > b ? 0 : 1] }), 0, 'calm', undefined, true);
      return;
    }
    // Every other filler is a joke, while there are untold jokes left.
    if (this.fillerCount % 2 === 0) {
      const joke = this.decks.draw('jokes', JOKES, undefined, false);
      if (joke) {
        const [setup, punch] = joke.split('|');
        const lines: Line[] = [{ text: this.fill(m, setup.trim()), mood: 'calm', voice: this.speaker.next }];
        if (punch) lines.push({ text: this.fill(m, punch.trim()), mood: 'excited', voice: this.speaker.other() });
        else if (this.rng.chance(0.6)) lines.push({ text: this.line(m, 'jokeReply'), mood: 'calm', voice: this.speaker.other() });
        this.speak(lines, 0, true);
        return;
      }
    }
    // Topics like stats and the sponsor need a rest between mentions.
    const all: LineKey[] = ['observation', 'observation', 'crowd', 'crowd', 'sponsorLine', 'stats', 'tactics'];
    const rest = (k: LineKey) => (k === 'sponsorLine' ? SPONSOR_COOLDOWN : TOPIC_COOLDOWN);
    const kinds = all.filter((k) => this.time - (this.topics.get(k) ?? -Infinity) > rest(k) || k === 'observation' || k === 'crowd');
    const kind = this.rng.pick(kinds);
    if (this.say(this.line(m, kind, { team: m.teams[this.rng.int(2)] }), 0, 'calm', undefined, true)) this.topics.set(kind, this.time);
  }

  /** Reacts to something that happened in the match. */
  private event(m: Match, e: MatchEvent): void {
    if (!this.speaker.active) return;
    const a = aboutOf(e);
    const next = this.speaker.next;
    const other = this.speaker.other();
    const say = (k: LineKey, prio: number, mood: Mood = 'calm', chance = 1) => {
      if (!this.rng.chance(chance)) return;
      // Routine calls leave out anyone named a moment ago (and skip the line if it needs them).
      const about = ROUTINE.has(k)
        ? { ...a, player: this.recentlyNamed(a.player) ? undefined : a.player, other: this.recentlyNamed(a.other) ? undefined : a.other }
        : a;
      const text = this.line(m, k, about);
      if (text && this.say(text, prio, mood, MAX_AGE[k])) this.markNamed(text, about.player, about.other);
    };
    switch (e.type) {
      case 'goal':
        this.goal(m, e.team, e.player);
        break;
      case 'kickoff':
        // The very first kick-off gets the welcome instead.
        if (e.reason === 'second-half') say('secondHalf', 2, 'excited');
        else if (e.reason === 'goal') say('restartAfterGoal', 1, 'calm', 0.7);
        break;
      case 'possess':
        // Name the player now and then.
        if (!e.player.isGK) say('possess', 0, 'calm', 0.5);
        break;
      case 'pass':
        if (e.speed > 300) say('longPass', 0, 'calm', 0.5);
        else say('pass', 0, 'calm', 0.3);
        break;
      case 'lob': {
        const p = e.player;
        if (p.team.depthOf(p.y) > 0.7 && Math.abs(p.x - 280) > 90) say('cross', 2, 'tense');
        else say('longPass', 0, 'calm', 0.5);
        break;
      }
      case 'through':
        say('through', 2, 'excited');
        break;
      case 'chance':
        say('chance', 2, 'tense', 0.8);
        break;
      case 'shot': {
        const t = e.player.team;
        this.shots[t.side]++;
        say(Math.abs(t.attackGoalY - e.player.y) > 200 ? 'longShot' : 'shot', 2, 'excited');
        break;
      }
      case 'header':
        say('header', 1, 'excited', 0.7);
        break;
      case 'save':
        if (e.speed > 220) {
          this.speak(
            [
              { text: this.line(m, 'save', a), mood: 'excited', voice: next },
              { text: this.rng.chance(0.5) ? this.line(m, 'saveReply', a) : '', mood: 'calm', voice: other },
            ],
            2,
          );
        } else say('catchIt', 1, 'calm', 0.6);
        break;
      case 'post':
        this.speak(
          [
            { text: this.line(m, 'post'), mood: 'excited', voice: next },
            { text: this.line(m, 'nearMissReply'), mood: 'sad', voice: other },
          ],
          3,
        );
        break;
      case 'miss':
        this.speak(
          [
            { text: this.line(m, e.height >= 20 ? 'over' : 'miss', a), mood: 'sad', voice: next },
            { text: this.rng.chance(0.4) ? this.line(m, 'nearMissReply') : '', mood: 'sad', voice: other },
          ],
          2,
        );
        break;
      case 'tackle':
        say('tackle', 1, 'calm', 0.5);
        break;
      case 'restart':
        if (e.restart === 'corner') say('corner', 1);
        else if (e.restart === 'throwin') say('throwin', 0, 'calm', 0.3);
        else if (e.restart === 'goalkick') say('goalkick', 0, 'calm', 0.4);
        break;
      case 'foul': {
        const about: About = { team: e.player.team, player: e.player, other: e.other };
        const key: LineKey = e.second ? 'secondYellow' : e.card === 'red' ? 'redCard' : e.card === 'yellow' ? 'yellowCard' : 'foul';
        const lines: Line[] = [{ text: this.line(m, key, about), mood: e.card === 'red' ? 'scream' : e.card ? 'excited' : 'tense', voice: next }];
        if (e.penalty) lines.push({ text: this.line(m, 'penalty', { team: e.other.team }), mood: 'excited', voice: other });
        else if (e.card) lines.push({ text: this.line(m, 'cardReply', about), mood: 'calm', voice: other });
        else if (this.rng.chance(0.4)) lines.push({ text: this.line(m, 'freekick', { team: e.other.team }), mood: 'calm', voice: other });
        this.speak(lines, e.card || e.penalty ? 3 : 2);
        break;
      }
      case 'retake':
        say('retake', 2);
        break;
      case 'addedtime': {
        const n = e.minutes;
        const words = ['', 'one', 'two', 'three', 'four', 'five', 'six'][n] ?? String(n);
        this.say(this.line(m, 'addedTime').replace('{added}', `${words} ${n === 1 ? 'minute' : 'minutes'}`), 2);
        break;
      }
      case 'halftime':
        this.speak(
          [
            { text: this.line(m, 'halftime'), mood: 'calm', voice: 0 },
            { text: this.line(m, 'score'), mood: 'calm', voice: 0 },
            { text: this.line(m, 'halftimeChat', { team: this.leaderOrHome(m) }), mood: 'calm', voice: 1 },
            { text: m.sponsor.slogan, mood: 'excited', voice: 0 },
          ],
          3,
        );
        break;
      case 'fulltime': {
        const [home, away] = m.teams;
        const winner = home.score === away.score ? undefined : home.score > away.score ? home : away;
        this.speak(
          [
            { text: this.line(m, 'fulltime'), mood: 'excited', voice: 0 },
            { text: winner ? this.line(m, 'win', { team: winner }) : this.line(m, 'draw'), mood: 'excited', voice: 0 },
            { text: this.line(m, 'score'), mood: 'calm', voice: 0 },
            { text: this.line(m, 'goodbye'), mood: 'calm', voice: 1 },
          ],
          3,
        );
        break;
      }
      default:
        break;
    }
  }

  private leaderOrHome(m: Match): Team {
    const [home, away] = m.teams;
    return away.score > home.score ? away : home;
  }

  private goal(m: Match, t: Team, scorer: Player | undefined): void {
    const opp = m.other(t);
    const own = !!scorer && scorer.team !== t;
    const us = t.score;
    const them = opp.score;
    let key: LineKey | null = null;
    if (us === 1 && them === 0) key = 'firstGoal';
    else if (us === them) key = 'equaliser';
    else if (us === them + 1 && them > 0) key = 'goAhead';
    else if (us > them + 1) key = 'extend';
    else if (us < them) key = 'pullBack';
    const a: About = { team: t, player: scorer };
    const lead = this.speaker.next;
    const co = this.speaker.other();
    this.speak(
      [
        { text: this.line(m, own ? 'ownGoalScream' : 'goalScream'), mood: own ? 'excited' : 'scream', voice: lead },
        { text: scorer ? this.line(m, own ? 'ownGoal' : 'scorer', a) : '', mood: own ? 'sad' : 'excited', voice: lead },
        { text: key ? this.line(m, key, { team: t }) : '', mood: 'excited', voice: lead },
        { text: this.line(m, own ? 'ownGoalReply' : 'goalReply', a), mood: own ? 'sad' : 'excited', voice: co },
        { text: this.line(m, 'score'), mood: 'calm', voice: lead },
      ],
      3,
    );
  }
}

export const commentary = new Commentator();
