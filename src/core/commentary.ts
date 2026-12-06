import { pick } from './math';
import type { Match, MatchEvent } from '../game/match';

/**
 * Two commentators who speak with the browser's built-in text-to-speech.
 * They try to find an old-school robotic voice (Macs still ship the 1980s
 * MacinTalk voices such as Fred and Zarvox), and otherwise pitch the
 * default voice down to sound like a home computer.
 *
 * Speech is best effort: some browsers have no voices at all, in which case
 * everything here quietly does nothing.
 */

/** Robotic voices, best first. Most are macOS novelty voices. */
const ROBOTS = ['Fred', 'Zarvox', 'Ralph', 'Trinoids', 'Albert', 'Junior', 'Kathy', 'Bahh', 'Bells'];

interface Caster {
  voice: SpeechSynthesisVoice | null;
  pitch: number;
  rate: number;
}

const LINES = {
  welcome: [
    'Welcome to Pixel Pitch! {home} versus {away}.',
    'Hello and welcome. It is {home} against {away}, and the crowd is buzzing.',
    'Good evening! {home} take on {away}. This match is brought to you by {sponsor}.',
  ],
  goal: ['Goal!', 'Goal! What a strike!', 'It is in the back of the net!', 'Goal! Unbelievable!', 'Get in! {team} score!', 'Goal! The crowd goes wild!'],
  score: ['{home} {hs}, {away} {as}.', 'That makes it {hs} {as}.'],
  save: ['Great save!', 'Saved by the keeper!', 'What hands!', 'The keeper says no!', 'Denied!'],
  post: ['Off the post!', 'Ooh, so close!', 'The woodwork saves them!', 'Clang! Off the frame!'],
  miss: ['Wide!', 'Just wide!', 'Not this time.', 'They will want that one back.', 'Over the bar!'],
  tackle: ['Great tackle!', 'Crunching tackle!', 'Won it back!', 'Nicked it!'],
  corner: ['Corner kick.', 'Corner to {team}.', 'They win a corner.'],
  retake: ['Let us try that again.', 'Oops. Take it again.', 'The referee is feeling generous today.'],
  halftime: ['That is half time. {sponsorSlogan}', 'Half time. Time for a quick snack. {sponsorSlogan}'],
  fulltime: ['It is all over!', 'There goes the final whistle!', 'Full time!'],
  win: ['{team} win it!', 'Victory for {team}!'],
  draw: ['It ends in a draw.', 'Honours even.'],
};

/** "OLD MILL UNITED" -> "Old Mill United", so voices don't spell names out letter by letter. */
function spoken(name: string): string {
  return name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

class Commentary {
  private enabled = true;
  private muted = false;
  private casters: [Caster, Caster] = [
    { voice: null, pitch: 0.7, rate: 1.05 },
    { voice: null, pitch: 1.3, rate: 1.1 },
  ];
  private next = 0;
  private busyUntil = 0;
  private quietUntil = 0;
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
    const voices = this.synth?.getVoices() ?? [];
    if (!voices.length) return;
    const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    const robots = ROBOTS.map((n) => english.find((v) => v.name === n || v.name.startsWith(`${n} `))).filter((v): v is SpeechSynthesisVoice => !!v);
    const fallback = english.find((v) => v.default) ?? english[0] ?? voices[0];
    if (robots.length) {
      // A real robot voice already sounds the part, so leave its pitch close to normal.
      this.casters[0] = { voice: robots[0], pitch: 1, rate: 1 };
      this.casters[1] = { voice: robots[1] ?? robots[0], pitch: robots[1] ? 1 : 1.4, rate: 1.05 };
    } else {
      // Pitch an ordinary voice down and up to make a "computer" double act.
      this.casters[0] = { voice: fallback, pitch: 0.3, rate: 1.0 };
      const other = english.find((v) => v !== fallback) ?? fallback;
      this.casters[1] = { voice: other, pitch: 1.6, rate: 1.1 };
    }
  }

  /**
   * Say a line. Priority 2 (goals, whistles) cuts in over anything; lower
   * priorities are skipped if someone is already talking, so the commentators
   * never fall behind the action.
   */
  say(text: string, priority = 1): void {
    if (!this.synth || !this.enabled || this.muted || !text) return;
    const now = performance.now();
    if (priority < 2 && (now < this.busyUntil || now < this.quietUntil || this.synth.speaking)) return;
    if (priority >= 2) this.synth.cancel();
    const c = this.casters[this.next];
    this.next = 1 - this.next;
    const u = new SpeechSynthesisUtterance(text);
    if (c.voice) u.voice = c.voice;
    u.pitch = c.pitch;
    u.rate = c.rate;
    u.volume = 1;
    this.synth.speak(u);
    // Rough guess at how long the line takes, in case "speaking" isn't reliable.
    this.busyUntil = now + 300 + text.length * 65;
  }

  /** Reacts to something that happened in the match. */
  event(m: Match, e: MatchEvent): void {
    const [home, away] = m.teams;
    const fill = (s: string) =>
      s
        .replace('{home}', spoken(home.data.name))
        .replace('{away}', spoken(away.data.name))
        .replace('{hs}', String(home.score))
        .replace('{as}', String(away.score))
        .replace('{team}', spoken(e.team?.data.name ?? ''))
        .replace('{sponsorSlogan}', m.sponsor.slogan)
        .replace('{sponsor}', m.sponsor.slogan.split('.')[0]);
    const line = (k: keyof typeof LINES) => fill(pick(LINES[k]));
    switch (e.type) {
      case 'goal':
        this.say(`${line('goal')} ${line('score')}`, 2);
        // Let the goal call finish before anything else is said.
        this.quietUntil = performance.now() + 4000;
        break;
      case 'save':
        if (e.power > 150) this.say(line('save'), 1);
        break;
      case 'post':
        this.say(line('post'), 1);
        break;
      case 'miss':
        this.say(line('miss'), 1);
        break;
      case 'tackle':
        if (Math.random() < 0.3) this.say(line('tackle'), 0);
        break;
      case 'restart':
        if (e.restart === 'corner') this.say(line('corner'), 0);
        break;
      case 'retake':
        this.say(line('retake'), 1);
        break;
      case 'halftime':
        this.say(line('halftime'), 2);
        break;
      case 'fulltime': {
        const winner = home.score > away.score ? home : away;
        const end = home.score === away.score ? line('draw') : pick(LINES.win).replace('{team}', spoken(winner.data.name));
        this.say(`${line('fulltime')} ${end} ${fill('{home} {hs}, {away} {as}.')}`, 2);
        break;
      }
      default:
        break;
    }
  }

  welcome(m: Match): void {
    const [home, away] = m.teams;
    this.say(
      pick(LINES.welcome)
        .replace('{home}', spoken(home.data.name))
        .replace('{away}', spoken(away.data.name))
        .replace('{sponsor}', m.sponsor.slogan.split('.')[0]),
      2,
    );
  }
}

export const commentary = new Commentary();
