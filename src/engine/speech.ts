/**
 * Text-to-speech for two voices, with moods and priorities, using the
 * browser's built-in speech synthesis.
 *
 * Browser speech can't act, but each line can have its own pitch, speed and
 * volume, so lines carry a mood. A new sequence of lines either cuts in or is
 * dropped, by priority, and a line that could not start in time is skipped,
 * so speech never lags behind the action.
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
  /**
   * How long (ms) the line stays worth saying if it can't start at once.
   * Defaults to 1500 for the first line of a sequence; later lines follow on.
   */
  maxAge?: number;
  /** Checked just before the line starts: false means it is no longer true, so it is skipped. */
  valid?: () => boolean;
}

interface Caster {
  voice: SpeechSynthesisVoice | null;
  pitch: number;
  rate: number;
}

/** Default lifetime (ms) of the first line of a sequence: after that it is dropped, not said late. */
const STALE = 1500;
/** A sequence that has been talking this long (ms) may be cut off by fresh action. */
const STALE_TALK = 2500;

interface Queued {
  line: Line;
  /** Don't start the line after this time (ms). */
  deadline: number;
}

export class Speaker {
  enabled = true;
  muted = false;
  /** Called after each line, e.g. to restart audio that the browser paused while speaking. */
  onLineEnd: (() => void) | null = null;
  private casters: [Caster, Caster] = [
    { voice: null, pitch: 0.95, rate: 1 },
    { voice: null, pitch: 1.2, rate: 1.06 },
  ];
  /** Lines still to say in the current sequence. */
  private queue: Queued[] = [];
  /** The utterance being spoken, if any. */
  private current: SpeechSynthesisUtterance | null = null;
  private seqPriority = 0;
  /** The current sequence is chat (filler, jokes), which gives way to the action. */
  private seqChat = false;
  private seqStart = 0;
  private safety: ReturnType<typeof setTimeout> | null = null;
  /** When speech was last cut off. Some browsers drop a line spoken straight after a cut, so wait a moment. */
  private cutAt = -Infinity;
  /** That moment, in ms. */
  cutGap = 120;
  /** The voice whose turn it is next. */
  next: Voice = 0;
  /** Time of the last line, in ms. */
  lastSpoke = 0;
  /** The line being said, for subtitles: when it started and (once known) when it ended, in ms. */
  caption: { text: string; voice: Voice; start: number; end: number | null } | null = null;
  /** Debug output: every line said, cut, dropped or skipped, and why. */
  log: ((msg: string) => void) | null = null;
  /** Names of the two voices in use, for the options screen. */
  voiceNames: [string, string] = ['', ''];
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

  /** Talking, or about to. */
  get busy(): boolean {
    return !!this.current || this.queue.length > 0;
  }

  /** Priority of what is being said now (-1 when quiet). */
  get priority(): number {
    return this.busy ? this.seqPriority : -1;
  }

  /**
   * Ends chat (see speak's `chat`) if that is what is being said, e.g. when an
   * attack builds. The sentence being spoken is finished, not cut off mid-word;
   * the rest of the chat is dropped.
   */
  interruptChat(reason: string): void {
    if (!this.seqChat || !this.queue.length) return;
    this.log?.(`END   chat after this line (${reason})`);
    this.queue = [];
  }

  stop(): void {
    const talking = !!this.current;
    this.queue = [];
    this.current = null;
    this.caption = null;
    this.clearSafety();
    this.synth?.cancel();
    if (talking) this.cutAt = performance.now();
  }

  /** The other voice from the one whose turn it is. */
  other(): Voice {
    return this.next === 0 ? 1 : 0;
  }

  private pickVoices(): void {
    const voices = (this.synth?.getVoices() ?? []).filter((v) => !AVOID.test(v.name));
    if (!voices.length) return;
    const english = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('en'));
    const pool = english.length ? english : voices;
    const find = (names: string[], not?: SpeechSynthesisVoice) => {
      for (const n of names) {
        const v = pool.find((x) => x !== not && x.name.toLowerCase().includes(n.toLowerCase()));
        if (v) return v;
      }
      return null;
    };
    const lead = find(this.preferred[0]) ?? pool.find((v) => /en-gb/i.test(v.lang)) ?? pool[0];
    const co = find(this.preferred[1], lead) ?? pool.find((v) => v !== lead) ?? lead;
    // With only one voice (common on Windows), make the two commentators sound
    // clearly different: a lower, slower lead and a higher, quicker co-commentator.
    const same = co === lead;
    this.casters = [
      { voice: lead, pitch: same ? 0.8 : 1, rate: same ? 0.95 : 1 },
      { voice: co, pitch: same ? 1.35 : 1, rate: same ? 1.1 : 1 },
    ];
    this.voiceNames = [lead.name, co.name];
  }

  /**
   * Speaks a sequence of lines, now or never: nothing is queued behind
   * something else, so the commentary is never late.
   *
   * While someone is talking, a new sequence cuts in if it matters more
   * (priority 3 over anything below it; 1-2 over chat below them), or if it
   * is action (2+) and the current talk has gone on a while (a goal's lines
   * only give way to another 3). Otherwise it is dropped. `chat` marks filler
   * that interruptChat() may stop.
   */
  speak(lines: Line[], priority: number, chat = false): boolean {
    if (!this.synth || !this.active) return false;
    lines = lines.filter((l) => l.text);
    if (!lines.length) return false;
    const now = performance.now();
    if (this.busy) {
      const cur = this.seqPriority;
      const longTalk = now - this.seqStart > STALE_TALK;
      const cut = priority > cur ? priority >= 3 || cur < 2 : priority >= 2 && longTalk && (cur < 3 || priority >= 3);
      if (!cut) {
        this.log?.(`DROP  p${priority} "${lines[0].text}" (busy with p${cur})`);
        return false;
      }
      this.log?.(`CUT   p${cur} for p${priority}`);
      // The other commentator jumps in, as if talking over their partner.
      const speaking = this.caption?.voice;
      if (speaking !== undefined && lines[0].voice === speaking) lines = lines.map((l) => ({ ...l, voice: l.voice === 0 ? 1 : 0 }));
      this.stop();
    }
    this.seqPriority = priority;
    this.seqChat = chat;
    this.seqStart = now;
    this.queue = lines.map((line, i) => ({ line, deadline: now + (line.maxAge ?? (i === 0 ? STALE : Infinity)) }));
    this.lastSpoke = now;
    this.next = lines[lines.length - 1].voice === 0 ? 1 : 0;
    this.pump();
    return true;
  }

  /** Says the next line in the queue, skipping any that went stale. */
  private pump(): void {
    const synth = this.synth;
    this.clearSafety();
    this.current = null;
    if (!synth) return;
    const now = performance.now();
    const wait = this.cutAt + this.cutGap - now;
    if (wait > 0 && this.queue.length) {
      this.safety = setTimeout(() => this.pump(), wait);
      return;
    }
    let q = this.queue.shift();
    while (q && (now > q.deadline || q.line.valid?.() === false)) {
      this.log?.(`SKIP  "${q.line.text}" (${now > q.deadline ? 'too late' : 'no longer true'})`);
      q = this.queue.shift();
    }
    if (!q) return;
    this.log?.(`SAY   p${this.seqPriority} v${q.line.voice} "${q.line.text}"`);
    const l = q.line;
    const c = this.casters[l.voice];
    const mood = MOODS[l.mood];
    const u = new SpeechSynthesisUtterance(l.text);
    if (c.voice) {
      u.voice = c.voice;
      u.lang = c.voice.lang;
    }
    u.pitch = Math.min(2, c.pitch * mood.pitch);
    u.rate = RATE * mood.rate * c.rate;
    u.volume = mood.volume;
    const done = () => {
      // Ignore the end of a line that was cut off: a new sequence owns the queue now.
      if (this.current !== u) return;
      if (this.caption) this.caption.end = performance.now();
      this.onLineEnd?.();
      this.pump();
    };
    u.onend = done;
    u.onerror = done;
    this.current = u;
    this.caption = { text: l.text, voice: l.voice, start: now, end: null };
    synth.speak(u);
    // Some browsers occasionally never report the end of a line: move on anyway.
    this.safety = setTimeout(done, 2500 + (l.text.length * 140) / u.rate);
  }

  private clearSafety(): void {
    if (this.safety !== null) clearTimeout(this.safety);
    this.safety = null;
  }
}
