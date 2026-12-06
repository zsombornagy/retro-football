import { sound } from './audio';
import type { Team } from '../game/entities';
import type { Match, MatchEvent } from '../game/match';
import { JOKES, LINES, MINUTE_CALLS, type LineKey } from './commentary-lines';

/**
 * Two commentators, spoken with the browser's built-in text-to-speech.
 *
 * They call the play (who's on the ball, passes, shots, crosses, saves),
 * react to goals with the score situation, keep an eye on the clock, and
 * fill quiet moments with chat and jokes.
 *
 * Browser speech can't act, but each line can have its own pitch, speed and
 * volume, so lines carry a mood: a goal is shouted high and long, a miss
 * sounds deflated, a chance builds up. Big moments are split into several
 * lines, shared between the two commentators.
 *
 * Every kind of line is dealt from a shuffled deck, so nothing comes round
 * again until the rest have been used, and jokes are never repeated in the
 * same match.
 *
 * Speech is best effort: some browsers have no voices, and then this does nothing.
 */

/** Clear voices, best first: a lead (British where possible) and a co-commentator. */
const LEAD = ['Daniel', 'Arthur', 'Oliver', 'Google UK English Male', 'Microsoft Ryan', 'Microsoft George', 'Microsoft Guy', 'Alex', 'Aaron', 'Tom'];
const CO = ['Samantha', 'Karen', 'Serena', 'Moira', 'Tessa', 'Google UK English Female', 'Google US English', 'Microsoft Sonia', 'Microsoft Aria', 'Microsoft Jenny', 'Microsoft Zira'];
/** Novelty voices that are hard to understand. */
const AVOID = /fred|zarvox|ralph|trinoids|albert|junior|bahh|bells|boing|bubbles|cellos|deranged|hysterical|organ|whisper|wobble|bad news|good news|jester|superstar/i;

/** Speaking speed. Below 1 is slower than the voice's normal pace. */
const RATE = 0.9;

export type Mood = 'calm' | 'tense' | 'excited' | 'scream' | 'sad';
const MOODS: Record<Mood, { pitch: number; rate: number; volume: number }> = {
  calm: { pitch: 1, rate: 1, volume: 0.9 },
  tense: { pitch: 1.08, rate: 1.04, volume: 1 },
  excited: { pitch: 1.2, rate: 1.08, volume: 1 },
  // Higher still and drawn out: "Goooal!"
  scream: { pitch: 1.4, rate: 0.75, volume: 1 },
  sad: { pitch: 0.88, rate: 0.88, volume: 0.85 },
};

interface Caster {
  voice: SpeechSynthesisVoice | null;
  pitch: number;
}

interface Spoken {
  text: string;
  mood: Mood;
  caster: 0 | 1;
}

/** "OLD MILL UNITED" -> "Old Mill United", so voices don't spell names out letter by letter. */
function spoken(name: string): string {
  return name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Deals lines without repeats. Each kind of line is a shuffled pile; when a
 * pile runs out it is reshuffled, except jokes: once told, a joke stays told.
 */
export class Decks {
  private piles = new Map<string, string[]>();

  reset(): void {
    this.piles.clear();
  }

  draw(key: string, all: readonly string[], ok: (s: string) => boolean = () => true, reuse = true): string | null {
    let pile = this.piles.get(key);
    if (!pile) {
      pile = shuffle([...all]);
      this.piles.set(key, pile);
    }
    let i = pile.findIndex(ok);
    if (i < 0 && reuse) {
      pile = shuffle([...all]);
      this.piles.set(key, pile);
      i = pile.findIndex(ok);
    }
    if (i < 0) return null;
    return pile.splice(i, 1)[0];
  }
}

class Commentary {
  private enabled = true;
  private muted = false;
  private casters: [Caster, Caster] = [
    { voice: null, pitch: 1 },
    { voice: null, pitch: 1.1 },
  ];
  private next: 0 | 1 = 0;
  private busyUntil = 0;
  private busyPriority = 0;
  /** Quiet time in match seconds, for filler chat. */
  private quiet = 0;
  private lastMinute = -1;
  private possession: [number, number] = [0, 0];
  private possessionSaid = 0;
  private shots: [number, number] = [0, 0];
  private fillerCount = 0;
  private decks = new Decks();
  private readonly synth: SpeechSynthesis | null =
    typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

  constructor() {
    if (!this.synth) return;
    this.pickVoices();
    // Chrome loads its voice list asynchronously.
    this.synth.addEventListener?.('voiceschanged', () => this.pickVoices());
  }

  get available(): boolean {
    return !!this.synth;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.stop();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (m) this.stop();
  }

  stop(): void {
    this.synth?.cancel();
    this.busyUntil = 0;
  }

  private pickVoices(): void {
    const voices = (this.synth?.getVoices() ?? []).filter((v) => !AVOID.test(v.name));
    if (!voices.length) return;
    const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    const find = (names: string[]) => {
      for (const n of names) {
        const v = english.find((x) => x.name.startsWith(n));
        if (v) return v;
      }
      return null;
    };
    const lead = find(LEAD) ?? english.find((v) => v.lang === 'en-GB') ?? english[0] ?? voices[0];
    const co = find(CO.filter((n) => !lead.name.startsWith(n))) ?? english.find((v) => v !== lead) ?? lead;
    this.casters = [
      { voice: lead, pitch: 1 },
      // With only one voice available, pitch the second commentator up a little.
      { voice: co, pitch: co === lead ? 1.15 : 1 },
    ];
  }

  /**
   * Speaks a sequence of lines. Priority 3 cuts in over anything; 2 cuts in
   * over chat (0-1) and queues behind other big moments; lower priorities are
   * dropped if someone is already talking, so the commentary never lags.
   */
  private speak(parts: Spoken[], priority: number): void {
    if (!this.synth || !this.enabled || this.muted) return;
    parts = parts.filter((p) => p.text);
    if (!parts.length) return;
    const now = performance.now();
    const busy = now < this.busyUntil || this.synth.speaking;
    let start = now;
    if (busy) {
      if (priority > this.busyPriority && (priority >= 3 || this.busyPriority < 2)) this.synth.cancel();
      else if (priority >= 2 && this.busyPriority >= 2) start = Math.max(now, this.busyUntil);
      else return;
    }
    let end = start;
    for (const p of parts) {
      const c = this.casters[p.caster];
      const mood = MOODS[p.mood];
      const u = new SpeechSynthesisUtterance(p.text);
      if (c.voice) u.voice = c.voice;
      u.pitch = Math.min(2, c.pitch * mood.pitch);
      u.rate = RATE * mood.rate;
      u.volume = mood.volume;
      // Safari can pause other audio while speaking: start it again afterwards.
      u.onend = () => sound.resume();
      this.synth.speak(u);
      // Rough guess at how long the line takes, plus a breath between lines.
      end += 400 + (p.text.length * 70) / u.rate;
    }
    this.busyUntil = end;
    this.busyPriority = priority;
    this.quiet = 0;
    this.next = parts[parts.length - 1].caster === 0 ? 1 : 0;
  }

  /** One line from the next commentator in turn. */
  private say(text: string, priority: number, mood: Mood = 'calm'): void {
    this.speak([{ text, mood, caster: this.next }], priority);
  }

  private other(): 0 | 1 {
    return this.next === 0 ? 1 : 0;
  }

  private fill(m: Match, s: string, e?: Partial<MatchEvent>): string {
    const [home, away] = m.teams;
    const lead = home.score === away.score ? null : home.score > away.score ? home : away;
    const t = e?.team ?? lead ?? home;
    return s
      .replace(/\{home\}/g, spoken(home.data.name))
      .replace(/\{away\}/g, spoken(away.data.name))
      .replace(/\{hs\}/g, home.score ? String(home.score) : 'nil')
      .replace(/\{as\}/g, away.score ? String(away.score) : 'nil')
      .replace(/\{team\}/g, spoken(t.data.name))
      .replace(/\{opp\}/g, spoken(m.other(t).data.name))
      .replace(/\{player\}/g, e?.player ? spoken(e.player.name) : '')
      .replace(/\{other\}/g, e?.other ? spoken(e.other.name) : '')
      .replace(/\{lead\}/g, lead ? spoken(lead.data.name) : '')
      .replace(/\{trail\}/g, lead ? spoken(m.other(lead).data.name) : '')
      .replace(/\{shots\}/g, String(this.shots[t.side]))
      .replace(/\{slogan\}/g, m.sponsor.slogan)
      .replace(/\{sponsor\}/g, m.sponsor.slogan.split('.')[0])
      .replace(/\{keeper\}/g, spoken(m.other(t).players[0].name));
  }

  /** A line of the given kind, never repeating until the others have been used. */
  private line(m: Match, key: LineKey, e?: Partial<MatchEvent>): string {
    const ok = (s: string) => (!!e?.player || !s.includes('{player}')) && (!!e?.other || !s.includes('{other}'));
    const s = this.decks.draw(key, LINES[key], ok);
    return s ? this.fill(m, s, e) : '';
  }

  /** A quick sound check from both commentators (Options screen). */
  test(): void {
    this.speak(
      [
        { text: 'Commentary on. Testing, one, two.', mood: 'calm', caster: 0 },
        { text: 'And it is a goal!', mood: 'scream', caster: 1 },
      ],
      3,
    );
  }

  welcome(m: Match): void {
    this.possession = [0, 0];
    this.possessionSaid = 0;
    this.shots = [0, 0];
    this.lastMinute = -1;
    this.quiet = 0;
    this.fillerCount = 0;
    this.decks.reset();
    this.speak(
      [
        { text: this.line(m, 'welcome'), mood: 'excited', caster: 0 },
        { text: this.line(m, 'welcomeReply'), mood: 'calm', caster: 1 },
      ],
      3,
    );
  }

  /** Called every step: the clock, possession and filler chat. */
  tick(m: Match, dt: number): void {
    if (m.phase !== 'play' && m.phase !== 'restart') return;
    this.quiet += dt;
    const o = m.ball.owner;
    if (o) this.possession[o.team.side] += dt;

    const min = m.minute();
    if (min !== this.lastMinute) {
      this.lastMinute = min;
      const calls = MINUTE_CALLS[min];
      if (calls) {
        const [home, away] = m.teams;
        const level = home.score === away.score;
        const parts: Spoken[] = [{ text: this.fill(m, this.decks.draw(`min${min}`, calls) ?? ''), mood: min >= 85 ? 'tense' : 'calm', caster: this.next }];
        if (min >= 85) parts.push({ text: this.line(m, level ? 'tightLate' : 'hangingOn'), mood: 'tense', caster: this.other() });
        else if (min >= 35) parts.push({ text: this.line(m, level ? 'tight' : 'leading'), mood: 'calm', caster: this.other() });
        this.speak(parts, 1);
        return;
      }
    }
    // Something to say when it has been quiet for a while.
    if (this.quiet > 5.5 && m.phase === 'play') this.filler(m);
  }

  private filler(m: Match): void {
    this.fillerCount++;
    const [a, b] = this.possession;
    const total = a + b;
    if (total - this.possessionSaid > 50 && Math.max(a, b) / total > 0.58) {
      this.possessionSaid = total;
      this.say(this.line(m, 'possession', { team: m.teams[a > b ? 0 : 1] }), 0);
      return;
    }
    // Every other filler is a joke, while there are untold jokes left.
    if (this.fillerCount % 2 === 0) {
      const joke = this.decks.draw('jokes', JOKES, undefined, false);
      if (joke) {
        const [setup, punch] = joke.split('|');
        const parts: Spoken[] = [{ text: this.fill(m, setup.trim()), mood: 'calm', caster: this.next }];
        if (punch) parts.push({ text: this.fill(m, punch.trim()), mood: 'excited', caster: this.other() });
        else if (Math.random() < 0.6) parts.push({ text: this.line(m, 'jokeReply'), mood: 'calm', caster: this.other() });
        this.speak(parts, 0);
        return;
      }
    }
    const kinds: LineKey[] = ['observation', 'observation', 'crowd', 'crowd', 'sponsorLine', 'stats', 'tactics'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const t = m.teams[Math.random() < 0.5 ? 0 : 1];
    this.say(this.line(m, kind, { team: t }), 0);
  }

  /** Reacts to something that happened in the match. */
  event(m: Match, e: MatchEvent): void {
    if (!this.synth || !this.enabled || this.muted) return;
    const t = e.team;
    const say = (k: LineKey, prio: number, mood: Mood = 'calm', chance = 1) => {
      if (Math.random() < chance) this.say(this.line(m, k, e), prio, mood);
    };
    switch (e.type) {
      case 'goal':
        this.goal(m, e);
        break;
      case 'kickoff':
        // The very first kick-off gets the welcome instead (it happens before we listen).
        if (m.clock < 0.5) say('secondHalf', 2, 'excited');
        else say('restartAfterGoal', 1, 'calm', 0.7);
        break;
      case 'possess':
        // Name the player now and then, like the old commentary did.
        if (e.player && !e.player.isGK) say('possess', 0, 'calm', 0.5);
        break;
      case 'pass':
        if (e.other && e.power > 300) say('longPass', 0, 'calm', 0.5);
        else say('pass', 0, 'calm', 0.3);
        break;
      case 'lob': {
        const p = e.player;
        if (p && t && t.ny(p.y) > 0.7 && Math.abs(p.x - 280) > 90) say('cross', 2, 'tense');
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
        if (t) this.shots[t.side]++;
        const p = e.player;
        const far = p && t ? Math.abs(t.attackGoalY - p.y) > 200 : false;
        say(far ? 'longShot' : 'shot', 2, 'excited');
        break;
      }
      case 'header':
        say('header', 1, 'excited', 0.7);
        break;
      case 'save':
        if (e.power > 220) {
          this.speak(
            [
              { text: this.line(m, 'save', e), mood: 'excited', caster: this.next },
              { text: Math.random() < 0.5 ? this.line(m, 'saveReply', e) : '', mood: 'calm', caster: this.other() },
            ],
            2,
          );
        } else say('catchIt', 1, 'calm', 0.6);
        break;
      case 'post':
        this.speak(
          [
            { text: this.line(m, 'post'), mood: 'excited', caster: this.next },
            { text: this.line(m, 'nearMissReply'), mood: 'sad', caster: this.other() },
          ],
          3,
        );
        break;
      case 'miss':
        this.speak(
          [
            { text: this.line(m, e.power >= 20 ? 'over' : 'miss', e), mood: 'sad', caster: this.next },
            { text: Math.random() < 0.4 ? this.line(m, 'nearMissReply') : '', mood: 'sad', caster: this.other() },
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
      case 'retake':
        say('retake', 2);
        break;
      case 'halftime':
        this.speak(
          [
            { text: this.line(m, 'halftime'), mood: 'calm', caster: 0 },
            { text: this.line(m, 'score'), mood: 'calm', caster: 0 },
            { text: this.line(m, 'halftimeChat', { team: this.leaderOrHome(m) }), mood: 'calm', caster: 1 },
            { text: m.sponsor.slogan, mood: 'excited', caster: 0 },
          ],
          3,
        );
        break;
      case 'fulltime': {
        const [home, away] = m.teams;
        const winner: Team | undefined = home.score === away.score ? undefined : home.score > away.score ? home : away;
        this.speak(
          [
            { text: this.line(m, 'fulltime'), mood: 'excited', caster: 0 },
            { text: winner ? this.line(m, 'win', { team: winner }) : this.line(m, 'draw'), mood: 'excited', caster: 0 },
            { text: this.line(m, 'score'), mood: 'calm', caster: 0 },
            { text: this.line(m, 'goodbye'), mood: 'calm', caster: 1 },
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

  private goal(m: Match, e: MatchEvent): void {
    const t = e.team!;
    const other = m.other(t);
    const own = !!e.player && e.player.team !== t;
    const us = t.score;
    const them = other.score;
    let key: LineKey | null = null;
    if (us === 1 && them === 0) key = 'firstGoal';
    else if (us === them) key = 'equaliser';
    else if (us === them + 1 && them > 0) key = 'goAhead';
    else if (us > them + 1) key = 'extend';
    else if (us < them) key = 'pullBack';
    const lead = this.next;
    const co = this.other();
    this.speak(
      [
        { text: this.line(m, own ? 'ownGoalScream' : 'goalScream'), mood: own ? 'excited' : 'scream', caster: lead },
        { text: e.player ? this.line(m, own ? 'ownGoal' : 'scorer', e) : '', mood: own ? 'sad' : 'excited', caster: lead },
        { text: key ? this.line(m, key, { team: t }) : '', mood: 'excited', caster: lead },
        { text: this.line(m, own ? 'ownGoalReply' : 'goalReply', e), mood: own ? 'sad' : 'excited', caster: co },
        { text: this.line(m, 'score'), mood: 'calm', caster: lead },
      ],
      3,
    );
  }
}

export const commentary = new Commentary();
