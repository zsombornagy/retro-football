/**
 * A tiny Web Audio synthesiser: no audio files, just oscillators and noise.
 *
 * Browsers only allow audio after a user gesture, so call unlock() from a key or
 * click handler. Everything else is safe to call before that: it does nothing.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  /** Everything plays through this, so muting is one gain change. */
  master: GainNode | null = null;
  /** Two seconds of white noise, shared by every noisy sound. */
  noise: AudioBuffer | null = null;
  private muted = false;
  private readonly onReady: Array<(a: AudioEngine) => void> = [];

  /** Runs once the audio context exists (straight away if it already does). */
  whenReady(fn: (a: AudioEngine) => void): void {
    if (this.ctx) fn(this);
    else this.onReady.push(fn);
  }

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
      for (const fn of this.onReady.splice(0)) fn(this);
    }
    this.resume();
  }

  /**
   * Restarts audio if the browser paused it. Browsers suspend audio until the page
   * has been clicked or a key pressed, and Safari can "interrupt" it, for example
   * while speech is playing. Safe to call often.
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

  /** A single enveloped oscillator note, optionally sliding to another pitch. */
  tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slideTo?: number): void {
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

  /** A short burst of band-passed noise (thuds, scuffs, snares). */
  burst(dur: number, vol: number, freq: number, type: BiquadFilterType = 'bandpass', delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.02);
  }

  /** Endless filtered noise (a crowd, wind). Returns its gain, starting silent. */
  noiseBed(freq: number, q: number): GainNode | null {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return null;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    return gain;
  }
}

/** The one audio engine the game uses. */
export const audio = new AudioEngine();
