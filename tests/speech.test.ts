import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Line } from '../src/engine/speech';

/** A stand-in for the browser's speech synthesis: records what is said, and lets the test end each line. */
class FakeSynth {
  said: string[] = [];
  current: { text: string; onend: (() => void) | null } | null = null;
  speaking = false;
  speak(u: { text: string; onend: (() => void) | null }) {
    this.said.push(u.text);
    this.current = u;
  }
  cancel() {
    this.current = null;
  }
  getVoices() {
    return [];
  }
  /** The current line finishes. */
  end() {
    const u = this.current;
    this.current = null;
    u?.onend?.();
  }
}

let synth: FakeSynth;
let now = 0;

beforeEach(() => {
  synth = new FakeSynth();
  now = 1000;
  vi.stubGlobal('window', { speechSynthesis: synth });
  vi.stubGlobal('SpeechSynthesisUtterance', class {
    voice = null; lang = ''; pitch = 1; rate = 1; volume = 1;
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(readonly text: string) {}
  });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const line = (text: string, extra: Partial<Line> = {}): Line => ({ text, mood: 'calm', voice: 0, ...extra });

async function speaker() {
  const { Speaker } = await import('../src/engine/speech');
  const s = new Speaker([[], []]);
  s.cutGap = 0;
  return s;
}

describe('speaker', () => {
  it('drops a new line while busy instead of saying it late', async () => {
    const s = await speaker();
    expect(s.speak([line('one'), line('two')], 1)).toBe(true);
    expect(s.speak([line('late chat')], 0)).toBe(false);
    synth.end();
    synth.end();
    expect(synth.said).toEqual(['one', 'two']);
  });

  it('lets a goal cut in over anything, and action cut in over chat', async () => {
    const s = await speaker();
    s.speak([line('chat'), line('more chat')], 0, true);
    expect(s.speak([line('shot!')], 2)).toBe(true);
    expect(s.speak([line('GOAL!')], 3)).toBe(true);
    expect(synth.said).toEqual(['chat', 'shot!', 'GOAL!']);
  });

  it('skips follow-up lines that are no longer true, or that waited too long', async () => {
    const s = await speaker();
    let goalSince = false;
    s.speak([line('great save'), line('keeper having a great game', { valid: () => !goalSince }), line('too slow', { maxAge: 500 }), line('fine')], 2);
    goalSince = true;
    now += 1000;
    synth.end();
    expect(synth.said).toEqual(['great save', 'fine']);
  });

  it('ends chat after the current sentence when an attack builds, but leaves play-by-play alone', async () => {
    const s = await speaker();
    s.speak([line('a joke'), line('the punchline')], 0, true);
    s.interruptChat('attack');
    expect(s.busy).toBe(true); // not cut off mid-word
    synth.end();
    expect(s.busy).toBe(false);
    expect(synth.said).toEqual(['a joke']);
    s.speak([line('Bramwick has it'), line('to Fennick')], 0);
    s.interruptChat('attack');
    synth.end();
    expect(synth.said).toEqual(['a joke', 'Bramwick has it', 'to Fennick']);
  });

  it('when cutting in, the other commentator takes over', async () => {
    const s = await speaker();
    s.speak([line('chat', { voice: 0 })], 0, true);
    s.speak([line('shot!', { voice: 0 }), line('saved!', { voice: 1 })], 2);
    expect(s.caption?.voice).toBe(1);
    synth.end();
    expect(s.caption?.voice).toBe(0);
  });
});
