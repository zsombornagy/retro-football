import { music } from './music';

/**
 * All sound is synthesised with the Web Audio API: no audio files needed.
 * Browsers only allow audio after a user gesture, so call unlock() from a key/click handler.
 */
class SoundFX {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private crowdGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = false;

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(ctx.destination);
      const len = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.startCrowd();
      music.attach(ctx, this.master, this.noise);
    }
    this.resume();
  }

  /**
   * Restarts audio if the browser paused it. Browsers suspend audio until the page
   * has been clicked or a key pressed, and Safari can "interrupt" it, for example
   * while speech is playing. Called regularly, and after every spoken line.
   */
  resume(): void {
    const ctx = this.ctx;
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {});
  }

  /** False when the browser is blocking sound (nothing has been clicked or pressed yet). */
  get running(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  /** Background crowd murmur level (0..1). */
  crowd(level: number): void {
    if (!this.ctx || !this.crowdGain) return;
    this.crowdGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.4);
  }

  kick(speed: number): void {
    const k = Math.min(1, 0.35 + speed / 600);
    this.tone(170, 0.09, 'sine', 0.55 * k, 0, 45);
    this.burst(0.03, 0.18 * k, 2500);
  }

  bounce(speed: number): void {
    this.tone(120, 0.05, 'sine', Math.min(0.3, speed / 700), 0, 60);
  }

  tackle(): void {
    this.burst(0.09, 0.3, 700);
  }

  catchBall(): void {
    this.tone(240, 0.07, 'triangle', 0.35, 0, 120);
  }

  post(): void {
    this.tone(1250, 0.35, 'triangle', 0.25);
    this.tone(1870, 0.25, 'triangle', 0.12);
  }

  whistle(count = 1, long = false): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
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
      osc.connect(g).connect(this.master);
      osc.start(t0);
      lfo.start(t0);
      osc.stop(t0 + dur + 0.05);
      lfo.stop(t0 + dur + 0.05);
    }
  }

  goal(): void {
    if (!this.ctx || !this.crowdGain) return;
    const t = this.ctx.currentTime;
    const g = this.crowdGain.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0.45, t, 0.08);
    g.setTargetAtTime(0.06, t + 2.6, 0.6);
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, 'square', 0.12, i * 0.12));
  }

  blip(): void {
    this.tone(880, 0.05, 'square', 0.1);
  }

  select(): void {
    this.tone(660, 0.06, 'square', 0.1);
    this.tone(990, 0.08, 'square', 0.1, 0.06);
  }

  private startCrowd(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.5;
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0;
    src.connect(filter).connect(this.crowdGain).connect(this.master);
    src.start();
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slideTo?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private burst(dur: number, vol: number, freq: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.02);
  }
}

export const sound = new SoundFX();
