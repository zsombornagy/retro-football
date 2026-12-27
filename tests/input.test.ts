import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEAMS } from '../src/data/teams';
import { Input } from '../src/engine/input';
import { STEP } from '../src/game/config';
import { Match } from '../src/game/sim/match';

const pad = (index: number, axes: number[] = [], button?: 'a' | 'b') => ({
  index, connected: true, axes, buttons: [{ pressed: button === 'a' }, { pressed: button === 'b' }],
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('gamepads', () => {
  it.each(['modern', 'classic'] as const)('cancels a %s kick on unplug and returns control to the same player', (scheme) => {
    const pads: (ReturnType<typeof pad> | null)[] = [pad(0, [], 'b'), pad(1)];
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    const input = new Input(new EventTarget() as Window);
    input.poll(STEP);
    const m = new Match({
      home: TEAMS[0], away: TEAMS[1], halfSeconds: 60, level: 1, practice: true, seed: 1, scheme,
      humans: input.list().map((device) => ({ device, side: 0 })),
    });
    const [h, other] = m.humans;
    const d = h.device;

    pads[0] = pad(0, [0.8, -0.6, -0.7, 0.5], 'a');
    input.poll(STEP);
    m.step(STEP);
    expect(h.charging && d.pressed.a && d.released.b && d.nav.right).toBe(true);

    pads[0] = null;
    pads[1] = pad(1, [-1, 0]);
    input.poll(STEP);
    m.step(STEP);
    expect(input.list()).toEqual([other.device]);
    expect(other.device.x).toBe(-1);
    expect.soft([d.x, d.y, d.rx, d.ry]).toEqual([0, 0, 0, 0]);
    for (const state of [d.held, d.pressed, d.released, d.nav]) expect.soft(Object.values(state)).not.toContain(true);
    expect.soft(h.charging).toBe(false);

    // Another slot can't take the kick, even after the original charge would have filled.
    pads[2] = pad(2, [0, 1], 'a');
    for (let i = 0; i < 40; i++) {
      input.poll(STEP);
      m.step(STEP);
    }
    expect.soft(m.phase).toBe('restart');
    expect(input.list().map((p) => p.id)).toEqual(['pad1', 'pad2']);

    pads[0] = pad(0, [1, 0], 'a');
    input.poll(STEP);
    expect.soft(input.devices.get('pad0')).toBe(d);
    expect.soft(d.x).toBe(1);
    expect(input.devices.get('pad1')).toBe(other.device);
    expect.soft(input.menu.right && input.menu.confirm).toBe(true);
    m.step(STEP);
    expect(h.charging).toBe(true);
    pads[0] = pad(0);
    input.poll(STEP);
    m.step(STEP);
    expect(m.phase).toBe('play');
  });
});
