/**
 * A tiny chiptune sequencer. The tunes are original and written below as
 * text, one bar per string, in eighth notes:
 *   "E5"  play a note,   "-"  hold the previous note,   "."  rest.
 * Instruments are synthesised: two pulse-wave voices, a triangle bass and noise drums.
 */

type ChordName = 'C' | 'Dm' | 'Em' | 'F' | 'G' | 'Am';

const CHORDS: Record<ChordName, number[]> = {
  C: [0, 4, 7],
  Dm: [2, 5, 9],
  Em: [4, 7, 11],
  F: [5, 9, 12],
  G: [7, 11, 14],
  Am: [9, 12, 16],
};

interface Section {
  melody: string[];
  /** One chord per bar, or two separated by a space (one per half bar). */
  chords: string[];
}

interface Track {
  bpm: number;
  sections: Section[];
  loop: boolean;
  /** Played after a non-looping track ends. */
  next?: TrackName;
  drums: boolean;
}

export type TrackName = 'menu' | 'fulltime';

const A: Section = {
  melody: [
    'E5 . G5 E5 C5 . D5 E5',
    'C5 . A4 . E5 . D5 C5',
    'A4 . C5 F5 E5 . D5 C5',
    'D5 . B4 . G4 . D5 .',
    'E5 . G5 E5 C6 . B5 G5',
    'A5 . E5 . C5 . E5 G5',
    'F5 . A5 F5 D5 . B4 D5',
    'C5 - - - . . G4 .',
  ],
  chords: ['C', 'Am', 'F', 'G', 'C', 'Am', 'F G', 'C'],
};

const B: Section = {
  melody: [
    'A4 C5 F5 A5 G5 . F5 .',
    'G5 . D5 . B4 . D5 G5',
    'E5 G5 B5 G5 E5 . D5 .',
    'C5 . E5 . A5 - - .',
    'F5 . A5 . C6 . A5 F5',
    'G5 . B5 . D6 . B5 G5',
    'E5 G5 C6 G5 E5 C5 E5 G5',
    'C6 - - - . . . .',
  ],
  chords: ['F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C'],
};

const FANFARE: Section = {
  melody: ['C5 E5 G5 C6 - . G5 C6', 'E6 - - - - - . .'],
  chords: ['C', 'C'],
};

const TRACKS: Record<TrackName, Track> = {
  menu: { bpm: 138, sections: [A, A, B, A], loop: true, drums: true },
  fulltime: { bpm: 150, sections: [FANFARE], loop: false, next: 'menu', drums: false },
};

const VOLUME = 0.42;

const NOTE_INDEX: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function noteToMidi(n: string): number {
  const m = /^([A-G])(#?)(\d)$/.exec(n);
  if (!m) throw new Error(`Bad note ${n}`);
  return 12 * (Number(m[3]) + 1) + NOTE_INDEX[m[1]] + (m[2] ? 1 : 0);
}

const midiToFreq = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

/** A note event on the 16th-note grid. */
interface Ev {
  step: number;
  len: number; // in 16ths
  midi: number;
}

interface Compiled {
  steps: number;
  lead: Ev[];
  bass: Ev[];
  arp: Ev[];
  stepDur: number;
}

/** Turns the text score into note events. */
function compile(t: Track): Compiled {
  const lead: Ev[] = [];
  const bass: Ev[] = [];
  const arp: Ev[] = [];
  let bar = 0;
  for (const sec of t.sections) {
    sec.melody.forEach((line, i) => {
      const base = (bar + i) * 16;
      let last: Ev | null = null;
      line.split(/\s+/).forEach((tok, j) => {
        if (tok === '-') {
          if (last) last.len += 2;
        } else if (tok === '.') {
          last = null;
        } else {
          last = { step: base + j * 2, len: 2, midi: noteToMidi(tok) };
          lead.push(last);
        }
      });
      const chords = sec.chords[i].split(' ') as ChordName[];
      for (let s = 0; s < 16; s++) {
        const chord = CHORDS[chords[Math.min(chords.length - 1, Math.floor((s / 16) * chords.length))]];
        if (s % 2 === 0) {
          // Bass: root, alternating octaves on eighth notes.
          bass.push({ step: base + s, len: 2, midi: 36 + chord[0] + (s % 4 === 2 ? 12 : 0) });
        }
        // Arpeggio: chord tones on every 16th.
        arp.push({ step: base + s, len: 1, midi: 60 + chord[s % 3] });
      }
    });
    bar += sec.melody.length;
  }
  return { steps: bar * 16, lead, bass, arp, stepDur: 60 / t.bpm / 4 };
}

function pulseWave(ctx: AudioContext, duty: number): PeriodicWave {
  const n = 32;
  const real = new Float32Array(n);
  const imag = new Float32Array(n);
  for (let i = 1; i < n; i++) real[i] = (4 / (i * Math.PI)) * Math.sin(i * Math.PI * duty);
  return ctx.createPeriodicWave(real, imag);
}

export class Music {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private pulse25: PeriodicWave | null = null;
  private pulse12: PeriodicWave | null = null;
  private wanted: TrackName | null = null;
  private playing: TrackName | null = null;
  private song: Compiled | null = null;
  private track: Track | null = null;
  private step = 0;
  private nextTime = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  enabled = true;

  /** Called once audio is unlocked. */
  attach(ctx: AudioContext, dest: AudioNode, noise: AudioBuffer): void {
    this.ctx = ctx;
    this.noise = noise;
    this.out = ctx.createGain();
    this.out.gain.value = this.enabled ? VOLUME : 0;
    this.out.connect(dest);
    this.pulse25 = pulseWave(ctx, 0.25);
    this.pulse12 = pulseWave(ctx, 0.125);
    this.start(this.wanted);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(on ? VOLUME : 0, this.ctx.currentTime, 0.05);
  }

  /** Switch tracks (null = silence). Asking for the track already playing does nothing. */
  play(name: TrackName | null): void {
    this.wanted = name;
    if (name === this.playing) return;
    this.start(name);
  }

  private start(name: TrackName | null): void {
    if (!this.ctx) return;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.playing = name;
    if (!name) {
      this.song = null;
      return;
    }
    this.track = TRACKS[name];
    this.song = compile(this.track);
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    // Schedule a little ahead on a timer: the standard Web Audio sequencing pattern.
    this.timer = setInterval(() => this.schedule(), 25);
    this.schedule();
  }

  private schedule(): void {
    const ctx = this.ctx;
    const song = this.song;
    const track = this.track;
    if (!ctx || !song || !track) return;
    while (this.nextTime < ctx.currentTime + 0.15) {
      if (this.step >= song.steps) {
        if (track.loop) {
          this.step = 0;
        } else {
          const next = track.next ?? null;
          this.playing = null;
          this.wanted = next;
          this.start(next);
          return;
        }
      }
      this.playStep(this.step, this.nextTime);
      this.step++;
      this.nextTime += song.stepDur;
    }
  }

  private playStep(s: number, t: number): void {
    const song = this.song!;
    const d = song.stepDur;
    for (const e of song.lead) if (e.step === s) this.voice(this.pulse25!, e.midi, t, e.len * d * 0.95, 0.16);
    for (const e of song.bass) if (e.step === s) this.voice('triangle', e.midi, t, e.len * d * 0.8, 0.32);
    for (const e of song.arp) if (e.step === s) this.voice(this.pulse12!, e.midi, t, d * 0.6, 0.04);
    if (this.track?.drums) {
      const k = s % 16;
      if (k === 0 || k === 8 || k === 10) this.kick(t);
      if (k === 4 || k === 12) this.snare(t);
      if (k % 2 === 0) this.hat(t, k % 4 === 2 ? 0.05 : 0.03);
    }
  }

  private voice(wave: PeriodicWave | OscillatorType, midi: number, t: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    if (wave instanceof PeriodicWave) osc.setPeriodicWave(wave);
    else osc.type = wave;
    osc.frequency.value = midiToFreq(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.setTargetAtTime(vol * 0.6, t + 0.02, 0.08);
    g.gain.setTargetAtTime(0, t + dur, 0.02);
    osc.connect(g).connect(this.out!);
    osc.start(t);
    osc.stop(t + dur + 0.15);
  }

  private kick(t: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(g).connect(this.out!);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  private snare(t: number): void {
    this.noiseHit(t, 0.12, 0.25, 'bandpass', 1800);
  }

  private hat(t: number, vol: number): void {
    this.noiseHit(t, 0.03, vol, 'highpass', 7000);
  }

  private noiseHit(t: number, dur: number, vol: number, type: BiquadFilterType, freq: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.out!);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }
}

export const music = new Music();
