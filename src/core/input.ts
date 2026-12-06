/**
 * Input: turns the keyboard (split into two control sets) and any number of
 * gamepads into a uniform list of "devices". Each device is one player's controls.
 */

export interface Device {
  id: string;
  name: string;
  kind: 'keyboard' | 'gamepad';
  /** Movement, -1..1 on each axis (analog for gamepads). */
  x: number;
  y: number;
  /** Held buttons. A = kick, B = switch player / lob. */
  a: boolean;
  b: boolean;
  start: boolean;
  /** Edges for this simulation step. */
  aPressed: boolean;
  aReleased: boolean;
  bPressed: boolean;
  startPressed: boolean;
  /** Directional presses with key-repeat, for menus. */
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

export interface MenuInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  confirm: boolean;
  back: boolean;
  pause: boolean;
}

interface KeyMap {
  id: string;
  name: string;
  up: string[];
  down: string[];
  left: string[];
  right: string[];
  a: string[];
  b: string[];
}

export const KEYMAPS: readonly KeyMap[] = [
  {
    id: 'kb1',
    name: 'KEYS WASD',
    up: ['KeyW'],
    down: ['KeyS'],
    left: ['KeyA'],
    right: ['KeyD'],
    a: ['Space', 'KeyF'],
    b: ['ShiftLeft', 'KeyG'],
  },
  {
    id: 'kb2',
    name: 'KEYS ARROWS',
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    a: ['Enter', 'NumpadEnter', 'Numpad0', 'Period', 'KeyL'],
    b: ['ShiftRight', 'Numpad1', 'Slash', 'KeyK'],
  },
];

const PREVENT_DEFAULT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Slash', 'Enter']);

const DEADZONE = 0.25;
const REPEAT_DELAY = 0.4;
const REPEAT_RATE = 0.1;

type Dir = 'left' | 'right' | 'up' | 'down';
const DIRS: readonly Dir[] = ['left', 'right', 'up', 'down'];

interface RawState {
  id: string;
  name: string;
  kind: Device['kind'];
  x: number;
  y: number;
  a: boolean;
  b: boolean;
  start: boolean;
}

/** The names of a device's two buttons, as printed in on-screen hints. */
export function buttonNames(d: Device): { kick: string; other: string } {
  if (d.id === 'kb1') return { kick: 'SPACE', other: 'SHIFT' };
  if (d.id === 'kb2') return { kick: 'ENTER', other: 'R-SHIFT' };
  return { kick: 'A', other: 'B' };
}

export function makeDevice(id: string, name: string, kind: Device['kind']): Device {
  return {
    id, name, kind, x: 0, y: 0, a: false, b: false, start: false,
    aPressed: false, aReleased: false, bPressed: false, startPressed: false,
    left: false, right: false, up: false, down: false,
  };
}

export class Input {
  readonly devices = new Map<string, Device>();
  readonly menu: MenuInput = { up: false, down: false, left: false, right: false, confirm: false, back: false, pause: false };
  private keys = new Set<string>();
  private pressedKeys = new Set<string>();
  private repeat = new Map<string, Record<Dir, number>>();

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (PREVENT_DEFAULT.has(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressedKeys.add(e.code);
      this.keys.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.keys.delete(e.code));
    target.addEventListener('blur', () => this.keys.clear());
  }

  /** Ordered list of current devices: keyboards first, then gamepads. */
  list(): Device[] {
    return [...this.devices.values()];
  }

  /** True on the step a raw key went down (used for a few global hotkeys). */
  keyPressed(code: string): boolean {
    return this.pressedKeys.has(code);
  }

  poll(dt: number): void {
    const raw: RawState[] = [];
    const down = (codes: string[]) => codes.some((c) => this.keys.has(c));

    for (const m of KEYMAPS) {
      let x = (down(m.right) ? 1 : 0) - (down(m.left) ? 1 : 0);
      let y = (down(m.down) ? 1 : 0) - (down(m.up) ? 1 : 0);
      if (x && y) {
        x *= Math.SQRT1_2;
        y *= Math.SQRT1_2;
      }
      raw.push({ id: m.id, name: m.name, kind: 'keyboard', x, y, a: down(m.a), b: down(m.b), start: this.keys.has('Escape') });
    }

    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let padNum = 0;
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      padNum++;
      const btn = (i: number) => !!pad.buttons[i]?.pressed;
      let x = pad.axes[0] ?? 0;
      let y = pad.axes[1] ?? 0;
      const mag = Math.hypot(x, y);
      if (mag < DEADZONE) {
        x = 0;
        y = 0;
      } else if (mag > 1) {
        x /= mag;
        y /= mag;
      }
      // D-pad overrides the stick.
      const dx = (btn(15) ? 1 : 0) - (btn(14) ? 1 : 0);
      const dy = (btn(13) ? 1 : 0) - (btn(12) ? 1 : 0);
      if (dx || dy) {
        const l = Math.hypot(dx, dy);
        x = dx / l;
        y = dy / l;
      }
      raw.push({
        id: `pad${pad.index}`,
        name: `PAD ${padNum}`,
        kind: 'gamepad',
        x,
        y,
        a: btn(0) || btn(2),
        b: btn(1) || btn(3),
        start: btn(9),
      });
    }

    const seen = new Set<string>();
    for (const r of raw) {
      seen.add(r.id);
      let d = this.devices.get(r.id);
      if (!d) {
        d = makeDevice(r.id, r.name, r.kind);
        this.devices.set(r.id, d);
      }
      d.name = r.name;
      d.aPressed = r.a && !d.a;
      d.aReleased = !r.a && d.a;
      d.bPressed = r.b && !d.b;
      d.startPressed = r.start && !d.start;
      d.a = r.a;
      d.b = r.b;
      d.start = r.start;
      d.x = r.x;
      d.y = r.y;
      this.updateRepeat(d, dt);
    }
    for (const id of [...this.devices.keys()]) if (!seen.has(id)) this.devices.delete(id);

    const all = this.list();
    const pads2 = all.filter((d) => d.kind === 'gamepad');
    const esc = this.pressedKeys.has('Escape');
    this.menu.up = all.some((d) => d.up);
    this.menu.down = all.some((d) => d.down);
    this.menu.left = all.some((d) => d.left);
    this.menu.right = all.some((d) => d.right);
    this.menu.confirm = all.some((d) => d.aPressed) || pads2.some((d) => d.startPressed);
    this.menu.back = esc || this.pressedKeys.has('Backspace') || pads2.some((d) => d.bPressed);
    this.menu.pause = esc || pads2.some((d) => d.startPressed);
    this.pressedKeys.clear();
  }

  private updateRepeat(d: Device, dt: number): void {
    let r = this.repeat.get(d.id);
    if (!r) {
      r = { left: 0, right: 0, up: 0, down: 0 };
      this.repeat.set(d.id, r);
    }
    const active: Record<Dir, boolean> = { left: d.x < -0.5, right: d.x > 0.5, up: d.y < -0.5, down: d.y > 0.5 };
    for (const k of DIRS) {
      const was = r[k];
      if (!active[k]) {
        r[k] = 0;
        d[k] = false;
        continue;
      }
      const now = was + dt;
      r[k] = now;
      if (was === 0) d[k] = true;
      else if (now < REPEAT_DELAY) d[k] = false;
      else if (was < REPEAT_DELAY) d[k] = true;
      else d[k] = Math.floor((now - REPEAT_DELAY) / REPEAT_RATE) > Math.floor((was - REPEAT_DELAY) / REPEAT_RATE);
    }
  }
}
