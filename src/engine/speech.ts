/**
 * Text-to-speech for two voices, with moods and priorities, using the
 * browser's built-in speech synthesis.
 *
 * Browser speech can't act, but each line can have its own pitch, speed and
 * volume, so lines carry a mood. Lines are queued or dropped by priority so
 * speech never lags behind the action.
 *
 * Speech is best effort: some browsers have no voices, and then this does nothing.
 */

export type Mood = 'calm' | 'tense' | 'excited' | 'scream' | 'sad';

const MOODS: Record<Mood, { pitch: number; rate: number; volume: number }> = {
  calm: { pitch: 1, rate: 1, volume: 0.9 },
  tense: { pitch: 1.08, rate: 1.04, volume: 1 },
  excited: { pitch: 1.2, rate: 1.08, volume: 1 },
  // Higher still and drawn out: "Goooal!"
  scream: { pitch: 1.4, rate: 0.75, volume: 1 },
  sad: { pitch: 0.88, rate: 0.88, volume: 0.85 },
};

/** Speaking speed. Below 1 is slower than the voice's normal pace. */
const RATE = 0.9;

/** Novelty voices that are hard to understand. */
const AVOID = /fred|zarvox|ralph|trinoids|albert|junior|bahh|bells|boing|bubbles|cellos|deranged|hysterical|organ|whisper|wobble|bad news|good news|jester|superstar/i;

export type Voice = 0 | 1;

export interface Line {
  text: string;
  mood: Mood;
  voice: Voice;
}

interface Caster {
  voice: SpeechSynthesisVoice | null;
  pitch: number;
}

export class Speaker {
  enabled = true;
  muted = false;
  /** Called after each line, e.g. to restart audio that the browser paused while speaking. */
  onLineEnd: (() => void) | null = null;
  private casters: [Caster, Caster] = [
    { voice: null, pitch: 1 },
    { voice: null, pitch: 1.1 },
  ];
  private busyUntil = 0;
  private busyPriority = 0;
  /** The voice whose turn it is next. */
  next: Voice = 0;
  /** Time of the last line, in ms. */
  lastSpoke = 0;
  private readonly synth: SpeechSynthesis | null =
    typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

  /**
   * @param preferred Voice names to look for, best first, for each of the two voices.
   */
  constructor(private readonly preferred: [string[], string[]]) {
    if (!this.synth) return;
    this.pickVoices();
    // Chrome loads its voice list asynchronously.
    this.synth.addEventListener?.('voiceschanged', () => this.pickVoices());
  }

  get available(): boolean {
    return !!this.synth;
  }

  get active(): boolean {
    return !!this.synth && this.enabled && !this.muted;
  }

  stop(): void {
    this.synth?.cancel();
    this.busyUntil = 0;
  }

  /** The other voice from the one whose turn it is. */
  other(): Voice {
    return this.next === 0 ? 1 : 0;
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
    const lead = find(this.preferred[0]) ?? english.find((v) => v.lang === 'en-GB') ?? english[0] ?? voices[0];
    const co = find(this.preferred[1].filter((n) => !lead.name.startsWith(n))) ?? english.find((v) => v !== lead) ?? lead;
    this.casters = [
      { voice: lead, pitch: 1 },
      // With only one voice available, pitch the second one up a little.
      { voice: co, pitch: co === lead ? 1.15 : 1 },
    ];
  }

  /**
   * Speaks a sequence of lines. Priority 3 cuts in over anything; 2 cuts in
   * over chat (0-1) and queues behind other big moments; lower priorities are
   * dropped if someone is already talking.
   */
  speak(lines: Line[], priority: number): void {
    if (!this.synth || !this.active) return;
    lines = lines.filter((l) => l.text);
    if (!lines.length) return;
    const now = performance.now();
    const busy = now < this.busyUntil || this.synth.speaking;
    let start = now;
    if (busy) {
      if (priority > this.busyPriority && (priority >= 3 || this.busyPriority < 2)) this.synth.cancel();
      else if (priority >= 2 && this.busyPriority >= 2) start = Math.max(now, this.busyUntil);
      else return;
    }
    let end = start;
    for (const l of lines) {
      const c = this.casters[l.voice];
      const mood = MOODS[l.mood];
      const u = new SpeechSynthesisUtterance(l.text);
      if (c.voice) u.voice = c.voice;
      u.pitch = Math.min(2, c.pitch * mood.pitch);
      u.rate = RATE * mood.rate;
      u.volume = mood.volume;
      u.onend = () => this.onLineEnd?.();
      this.synth.speak(u);
      // Rough guess at how long the line takes, plus a breath between lines.
      end += 400 + (l.text.length * 70) / u.rate;
    }
    this.busyUntil = end;
    this.busyPriority = priority;
    this.lastSpoke = now;
    this.next = lines[lines.length - 1].voice === 0 ? 1 : 0;
  }
}
