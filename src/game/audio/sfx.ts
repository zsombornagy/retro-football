import { audio } from '../../engine/audio';

/** The game's sound effects, all synthesised (see engine/audio.ts). */
class SoundEffects {
  private crowdGain: GainNode | null = null;

  constructor() {
    audio.whenReady((a) => {
      this.crowdGain = a.noiseBed(520, 0.5);
    });
  }

  /** Background crowd murmur level (0..1), eased towards. */
  crowd(level: number): void {
    if (!audio.ctx || !this.crowdGain) return;
    this.crowdGain.gain.setTargetAtTime(level, audio.ctx.currentTime, 0.4);
  }

  kick(speed: number): void {
    const k = Math.min(1, 0.35 + speed / 600);
    audio.tone(170, 0.09, 'sine', 0.55 * k, 0, 45);
    audio.burst(0.03, 0.18 * k, 2500);
  }

  bounce(speed: number): void {
    audio.tone(120, 0.05, 'sine', Math.min(0.3, speed / 700), 0, 60);
  }

  /** A leg swung in: a short airy swish. */
  swish(): void {
    audio.burst(0.06, 0.12, 2200);
  }

  tackle(): void {
    audio.burst(0.09, 0.3, 700);
  }

  catchBall(): void {
    audio.tone(240, 0.07, 'triangle', 0.35, 0, 120);
  }

  post(): void {
    audio.tone(1250, 0.35, 'triangle', 0.25);
    audio.tone(1870, 0.25, 'triangle', 0.12);
  }

  /** A referee's whistle: a high sine with a fast warble, `count` blasts. */
  whistle(count = 1, long = false): void {
    const ctx = audio.ctx;
    if (!ctx || !audio.master) return;
    const dur = long ? 0.55 : 0.2;
    for (let i = 0; i < count; i++) {
      const t0 = ctx.currentTime + i * (dur + 0.18);
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 2750;
      lfo.frequency.value = 32;
      lfoGain.gain.value = 160;
      lfo.connect(lfoGain).connect(osc.frequency);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.02);
      g.gain.setValueAtTime(0.16, t0 + dur - 0.04);
      g.gain.linearRampToValueAtTime(0, t0 + dur);
      osc.connect(g).connect(audio.master);
      osc.start(t0);
      lfo.start(t0);
      osc.stop(t0 + dur + 0.05);
      lfo.stop(t0 + dur + 0.05);
    }
  }

  /** The crowd roars, then settles, under a rising jingle. */
  goal(): void {
    if (!audio.ctx || !this.crowdGain) return;
    const t = audio.ctx.currentTime;
    const g = this.crowdGain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0.45, t, 0.08);
    g.setTargetAtTime(0.06, t + 2.6, 0.6);
    [523, 659, 784, 1047].forEach((f, i) => audio.tone(f, 0.16, 'square', 0.12, i * 0.12));
  }

  blip(): void {
    audio.tone(880, 0.05, 'square', 0.1);
  }

  select(): void {
    audio.tone(660, 0.06, 'square', 0.1);
    audio.tone(990, 0.08, 'square', 0.1, 0.06);
  }
}

export const sfx = new SoundEffects();
