import { pick } from './math';
import type { Team } from '../game/entities';
import type { Match, MatchEvent } from '../game/match';

/**
 * Two commentators, spoken with the browser's built-in text-to-speech.
 *
 * They call the play (who's on the ball, passes, shots, crosses, saves),
 * react to goals with the score situation, keep an eye on the clock, and
 * fill quiet moments with chat. Lines have a priority: big moments cut in,
 * small ones are skipped if someone is already talking, so the commentary
 * never falls behind the game.
 *
 * Speech is best effort: some browsers have no voices, and then this does nothing.
 */

/** Clear voices, best first: a lead (British where possible) and a co-commentator. */
const LEAD = ['Daniel', 'Arthur', 'Oliver', 'Google UK English Male', 'Microsoft Ryan', 'Microsoft George', 'Microsoft Guy', 'Alex', 'Aaron', 'Tom'];
const CO = ['Samantha', 'Karen', 'Serena', 'Moira', 'Tessa', 'Google UK English Female', 'Google US English', 'Microsoft Sonia', 'Microsoft Aria', 'Microsoft Jenny', 'Microsoft Zira'];
/** Novelty voices that are hard to understand. */
const AVOID = /fred|zarvox|ralph|trinoids|albert|junior|bahh|bells|boing|bubbles|cellos|deranged|hysterical|organ|whisper|wobble|bad news|good news|jester|superstar/i;

const LINES = {
  welcome: [
    'Hello and welcome to Pixel Pitch! {home} take on {away}, and this match is brought to you by {sponsor}.',
    'Good evening, everybody. It is {home} against {away}, and the crowd are ready.',
    'Welcome along! {home} versus {away}. What a night for football.',
  ],
  kickoff: ['{team} get us started.', 'And we are under way!', '{team} kick off.'],
  restartAfterGoal: ['{team} get us going again.', '{team} kick off. They need a response.', 'Back to the centre spot.'],
  possess: ['{player}.', '{player}.', '{player}, on the ball.', '{player} has it.', 'Now {player}.', '{player} for {team}.'],
  pass: ['{player} to {other}.', '{player}, finds {other}.', 'Nice ball to {other}.', 'Simple pass to {other}.', '{other}.'],
  longPass: ['Long ball from {player}.', '{player} goes long.', 'Hit long towards {other}.'],
  cross: ['{player} crosses it in!', 'In comes the cross from {player}!', 'Whipped in by {player}!', 'Ball into the box!'],
  through: ['Lovely through ball to {other}!', '{player} splits the defence!', 'What a pass from {player}!', '{other} is through!'],
  chance: ['{player} is in the box!', 'Here is a chance for {player}!', '{player}, in on goal!', 'Danger here for {opp}!'],
  shot: ['{player} shoots!', '{player} has a go!', 'Shot from {player}!', '{player} strikes!'],
  longShot: ['{player} tries a long shot!', 'Speculative from {player}!', 'Long range effort from {player}!'],
  header: ['{player} heads it!', 'A header from {player}!', 'Up goes {player}!'],
  goal: ['Goal!', 'Goal! What a finish!', 'It is in the back of the net!', 'Goal! Unbelievable!', 'Goal! Get in there!', 'Goal! The crowd goes wild!'],
  scorer: ['{player} scores for {team}!', 'And it is {player}!', 'What a moment for {player}!', '{player}, take a bow!'],
  ownGoal: ['Oh no, it is an own goal by {player}!', 'Disaster for {player}! Into the wrong net!', 'An own goal! {player} will not want to see that again.'],
  firstGoal: ['{team} take the lead!', 'The first goal goes to {team}!'],
  equaliser: ['{team} are level!', 'The equaliser!', 'All square again!'],
  goAhead: ['{team} are back in front!', '{team} lead again!'],
  extend: ['{team} extend their lead!', '{team} are running away with this!', 'That is surely game over now.'],
  pullBack: ['{team} pull one back!', 'Game on! {team} have one back.'],
  score: ['{home} {hs}, {away} {as}.', 'That makes it {hs} {as}.'],
  save: ['Great save by {player}!', 'Saved by {player}!', 'What hands from {player}!', '{player} says no!', 'Denied by {player}!'],
  catchIt: ['{player} gathers it.', 'Comfortable for {player}.', 'Into the arms of {player}.', '{player} claims it.'],
  post: ['Off the post!', 'Ooh, so close!', 'The woodwork saves them!', 'Clang! Off the frame!', 'It hits the post!'],
  miss: ['Wide!', 'Just wide!', 'Not this time.', 'That was close!', 'The fans thought that was in!'],
  over: ['Over the bar!', 'That went high and handsome.', 'Into the crowd!'],
  tackle: ['Great tackle from {player}!', '{player} wins it back.', 'Strong challenge by {player}.', 'Nicked away by {player}.', '{player} with the tackle.'],
  slide: ['Sliding tackle!', 'In goes the slide!'],
  corner: ['Corner kick to {team}.', 'They win a corner.', 'A corner for {team}. Everybody forward!'],
  throwin: ['Throw in.', 'Throw in to {team}.'],
  goalkick: ['Goal kick.', 'Goal kick for {team}.'],
  retake: ['Let us try that again.', 'Oops. Take it again.', 'The referee is feeling generous today.'],
  halftime: [
    'That is half time. {home} {hs}, {away} {as}. {slogan}',
    'The referee blows for half time. {home} {hs}, {away} {as}. Time for a snack. {slogan}',
  ],
  secondHalf: ['Here we go with the second half.', 'The teams are back out. Second half under way.'],
  fulltime: ['It is all over!', 'There goes the final whistle!', 'Full time!'],
  win: ['{team} win it!', 'Victory for {team}!', 'The points go to {team}!'],
  draw: ['It ends in a draw.', 'Honours even.', 'Nothing to separate them.'],
  minute: {
    20: ['Twenty minutes gone.', 'We are twenty minutes in.'],
    35: ['Ten minutes to half time.'],
    44: ['We are almost at half time.'],
    60: ['An hour played.'],
    75: ['Fifteen minutes to go.'],
    85: ['Five minutes left!', 'Into the last five minutes!'],
    89: ['We are into the final minute!', 'Last minute!'],
  } as Record<number, string[]>,
  tight: ['It is all square.', 'Still level.', 'Nothing in it.'],
  leading: ['{lead} are ahead.', '{lead} are in front.', '{lead} lead, {trail} need a goal.'],
  hangingOn: ['Can {lead} hang on?', '{trail} are running out of time!'],
  possession: ['{team} are seeing a lot of the ball.', '{team} are dominating possession.', '{opp} cannot get the ball off {team}.'],
  filler: [
    'The crowd are loving this.',
    'Lovely evening for football.',
    'Both teams playing in the right spirit.',
    'You can feel the tension in the stadium.',
    'The pitch looks perfect tonight. Every blade of grass is a pixel.',
    'I once scored a goal like this, you know. In my dreams.',
    'Somebody in the crowd is waving a giant foam hand.',
    'The manager is pacing up and down the touchline.',
    'They will be talking about this one at school tomorrow.',
    '{slogan}',
    'This match comes to you in glorious sixteen colours.',
    'The groundsman is very proud of those stripes.',
    'A lovely bit of football, this.',
    'Patient build up play here.',
    'The referee is having a good game so far.',
    'I see a pigeon on the crossbar. No, wait, it has gone.',
  ],
};

interface Caster {
  voice: SpeechSynthesisVoice | null;
  pitch: number;
  rate: number;
}

/** "OLD MILL UNITED" -> "Old Mill United", so voices don't spell names out letter by letter. */
function spoken(name: string): string {
  return name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

class Commentary {
  private enabled = true;
  private muted = false;
  private casters: [Caster, Caster] = [
    { voice: null, pitch: 1, rate: 1.08 },
    { voice: null, pitch: 1.1, rate: 1.1 },
  ];
  private next = 0;
  private busyUntil = 0;
  private busyPriority = 0;
  /** Quiet time in match seconds, for filler chat. */
  private quiet = 0;
  private lastMinute = -1;
  private possession: [number, number] = [0, 0];
  private possessionSaid = 0;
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
        const v = english.find((x) => x.name === n || x.name.startsWith(`${n} `) || x.name.startsWith(n));
        if (v) return v;
      }
      return null;
    };
    const lead = find(LEAD) ?? english.find((v) => v.lang === 'en-GB') ?? english[0] ?? voices[0];
    const co = find(CO.filter((n) => n !== lead.name)) ?? english.find((v) => v !== lead) ?? lead;
    this.casters = [
      { voice: lead, pitch: 1, rate: 1.08 },
      { voice: co, pitch: co === lead ? 1.15 : 1, rate: 1.1 },
    ];
  }

  /**
   * Say a line. Priority 3 cuts in over anything; 2 cuts in over chat (0-1);
   * lower priorities wait their turn and are dropped if someone is talking.
   */
  say(text: string, priority = 1, caster?: 0 | 1): void {
    if (!this.synth || !this.enabled || this.muted || !text) return;
    const now = performance.now();
    const busy = now < this.busyUntil || this.synth.speaking;
    let queued = false;
    if (busy) {
      if (priority > this.busyPriority && (priority >= 3 || this.busyPriority < 2)) this.synth.cancel();
      else if (priority >= 2 && this.busyPriority >= 2) queued = true; // two big moments in a row: say both
      else return;
    }
    const who = caster ?? this.next;
    this.next = who === 0 ? 1 : 0;
    const c = this.casters[who];
    const u = new SpeechSynthesisUtterance(text);
    if (c.voice) u.voice = c.voice;
    u.pitch = c.pitch;
    u.rate = c.rate;
    u.volume = 1;
    this.synth.speak(u);
    // Rough guess at how long the line takes, in case "speaking" isn't reliable.
    this.busyUntil = (queued ? this.busyUntil : now) + 250 + text.length * 62;
    this.busyPriority = priority;
    this.quiet = 0;
  }

  private fill(m: Match, s: string, e?: Partial<MatchEvent>): string {
    const [home, away] = m.teams;
    const team = e?.team;
    const lead = home.score === away.score ? null : home.score > away.score ? home : away;
    return s
      .replace(/\{home\}/g, spoken(home.data.name))
      .replace(/\{away\}/g, spoken(away.data.name))
      .replace(/\{hs\}/g, home.score ? String(home.score) : 'nil')
      .replace(/\{as\}/g, away.score ? String(away.score) : 'nil')
      .replace(/\{team\}/g, team ? spoken(team.data.name) : '')
      .replace(/\{opp\}/g, team ? spoken(m.other(team).data.name) : '')
      .replace(/\{player\}/g, e?.player ? spoken(e.player.name) : '')
      .replace(/\{other\}/g, e?.other ? spoken(e.other.name) : '')
      .replace(/\{lead\}/g, lead ? spoken(lead.data.name) : '')
      .replace(/\{trail\}/g, lead ? spoken(m.other(lead).data.name) : '')
      .replace(/\{slogan\}/g, m.sponsor.slogan)
      .replace(/\{sponsor\}/g, m.sponsor.slogan.split('.')[0]);
  }

  private line(m: Match, key: Exclude<keyof typeof LINES, 'minute'>, e?: Partial<MatchEvent>): string {
    // Only lines whose names we actually know.
    const ok = LINES[key].filter((s) => (e?.player || !s.includes('{player}')) && (e?.other || !s.includes('{other}')));
    return ok.length ? this.fill(m, pick(ok), e) : '';
  }

  welcome(m: Match): void {
    this.possession = [0, 0];
    this.possessionSaid = 0;
    this.lastMinute = -1;
    this.quiet = 0;
    this.say(this.line(m, 'welcome'), 3, 0);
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
      const calls = LINES.minute[min];
      if (calls) {
        let text = pick(calls);
        const [home, away] = m.teams;
        if (min >= 85) text += ` ${this.line(m, home.score === away.score ? 'tight' : 'hangingOn')}`;
        else if (min >= 35) text += ` ${this.line(m, home.score === away.score ? 'tight' : 'leading')}`;
        this.say(this.fill(m, text), 1);
        return;
      }
    }
    if (this.quiet > 6 && m.phase === 'play') {
      const [a, b] = this.possession;
      const total = a + b;
      if (total - this.possessionSaid > 60 && Math.max(a, b) / total > 0.6) {
        this.possessionSaid = total;
        this.say(this.line(m, 'possession', { team: m.teams[a > b ? 0 : 1] }), 0);
      } else {
        this.say(this.line(m, 'filler'), 0);
      }
    }
  }

  /** Reacts to something that happened in the match. */
  event(m: Match, e: MatchEvent): void {
    if (!this.synth || !this.enabled || this.muted) return;
    const t = e.team;
    const say = (k: Exclude<keyof typeof LINES, 'minute'>, prio: number, chance = 1) => {
      if (Math.random() < chance) this.say(this.line(m, k, e), prio);
    };
    switch (e.type) {
      case 'goal':
        this.goal(m, e);
        break;
      case 'kickoff':
        // The very first kick-off gets the welcome instead (it happens before we listen).
        if (m.clock < 0.5) say('secondHalf', 2);
        else say('restartAfterGoal', 1, 0.7);
        break;
      case 'possess':
        // Name the player now and then, like the old commentary did.
        if (e.player && !e.player.isGK) say('possess', 0, 0.55);
        break;
      case 'pass':
        if (e.other && e.power > 300) say('longPass', 0, 0.5);
        else say('pass', 0, 0.3);
        break;
      case 'lob': {
        const p = e.player;
        if (p && t && t.ny(p.y) > 0.7 && Math.abs(p.x - 280) > 90) say('cross', 2);
        else say('longPass', 0, 0.5);
        break;
      }
      case 'through':
        say('through', 2);
        break;
      case 'chance':
        say('chance', 2, 0.8);
        break;
      case 'shot': {
        const p = e.player;
        const far = p && t ? Math.abs(t.attackGoalY - p.y) > 200 : false;
        say(far ? 'longShot' : 'shot', 2);
        break;
      }
      case 'header':
        say('header', 2, 0.8);
        break;
      case 'save':
        if (e.power > 220) say('save', 2);
        else say('catchIt', 1, 0.6);
        break;
      case 'post':
        say('post', 3);
        break;
      case 'miss':
        say(e.power >= 20 ? 'over' : 'miss', 2);
        break;
      case 'tackle':
        say('tackle', 1, 0.5);
        break;
      case 'restart':
        if (e.restart === 'corner') say('corner', 1);
        else if (e.restart === 'throwin') say('throwin', 0, 0.3);
        else if (e.restart === 'goalkick') say('goalkick', 0, 0.4);
        break;
      case 'retake':
        say('retake', 2);
        break;
      case 'halftime':
        say('halftime', 3);
        break;
      case 'fulltime': {
        const [home, away] = m.teams;
        const winner: Team | undefined = home.score === away.score ? undefined : home.score > away.score ? home : away;
        const end = winner ? this.line(m, 'win', { team: winner }) : this.line(m, 'draw');
        this.say(`${this.line(m, 'fulltime')} ${end} ${this.line(m, 'score')}`, 3);
        break;
      }
      default:
        break;
    }
  }

  private goal(m: Match, e: MatchEvent): void {
    const t = e.team!;
    const other = m.other(t);
    const own = !!e.player && e.player.team !== t;
    const parts = [this.line(m, 'goal')];
    if (e.player) parts.push(this.line(m, own ? 'ownGoal' : 'scorer', e));
    // What the goal means for the score.
    const us = t.score;
    const them = other.score;
    let key: Exclude<keyof typeof LINES, 'minute'> | null = null;
    if (us === 1 && them === 0) key = 'firstGoal';
    else if (us === them) key = 'equaliser';
    else if (us === them + 1 && them > 0) key = 'goAhead';
    else if (us > them + 1) key = 'extend';
    else if (us < them) key = 'pullBack';
    if (key) parts.push(this.line(m, key, { team: t }));
    parts.push(this.line(m, 'score'));
    this.say(parts.join(' '), 3);
  }
}

export const commentary = new Commentary();
