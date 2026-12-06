/**
 * Input: turns the keyboard (split into two control sets) and any number of
 * gamepads into a uniform list of "devices". Each device is one player's controls.
 */

/** Which buttons do what. Modern is modelled on today's console football games; classic uses two buttons. */
export type Scheme = 'modern' | 'classic';

export interface Device {
  id: string;
  name: string;
  kind: 'keyboard' | 'gamepad';
  /** Movement, -1..1 on each axis (analog for gamepads). */
  x: number;
  y: number;
  /** Right stick (gamepads only), used to flick to a teammate. */
  rx: number;
  ry: number;
  /**
   * Held buttons. Modern: a = pass, b = lob / tackle, x = shoot / slide,
   * y = through ball, sw = switch player / call a run, mod = finesse / team press.
   * Classic: a = kick, b = switch / lob.
   */
  a: boolean;
  b: boolean;
  x2: boolean;
  y2: boolean;
  sw: boolean;
  mod: boolean;
  sprint: boolean;
  start: boolean;
  /** Edges for this simulation step. */
  aPressed: boolean;
  aReleased: boolean;
  bPressed: boolean;
  xPressed: boolean;
  yPressed: boolean;
  swPressed: boolean;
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

type Button = 'a' | 'b' | 'x2' | 'y2' | 'sw' | 'mod' | 'sprint';

interface KeyMap {
  id: string;
  name: string;
  up: string[];
  down: string[];
  left: string[];
  right: string[];
  classic: Partial<Record<Button, string[]>>;
  modern: Partial<Record<Button, string[]>>;
}

export const KEYMAPS: readonly KeyMap[] = [
  {
    id: 'kb1',
    name: 'KEYS WASD',
    up: ['KeyW'],
    down: ['KeyS'],
    left: ['KeyA'],
    right: ['KeyD'],
    classic: { a: ['Space', 'KeyF'], b: ['ShiftLeft', 'KeyG'] },
    modern: { a: ['Space'], x2: ['KeyE'], b: ['KeyQ'], y2: ['KeyR'], sw: ['KeyF'], mod: ['KeyC'], sprint: ['ShiftLeft'] },
  },
  {
    id: 'kb2',
    name: 'KEYS ARROWS',
    up: ['ArrowUp'],
    down: ['ArrowDown'],
    left: ['ArrowLeft'],
    right: ['ArrowRight'],
    classic: { a: ['Enter', 'NumpadEnter', 'Numpad0', 'Period', 'KeyL'], b: ['ShiftRight', 'Numpad1', 'Slash', 'KeyK'] },
    modern: {
      a: ['Period', 'Enter', 'Numpad0'],
      x2: ['Slash', 'Numpad1'],
      b: ['Comma', 'Numpad2'],
      y2: ['KeyL', 'Numpad3'],
      sw: ['KeyK', 'Numpad4'],
      mod: ['KeyJ', 'Numpad5'],
      sprint: ['ShiftRight'],
    },
  },
];

/** On-screen names for each device's buttons, used by hints and menus. */
export interface ButtonNames {
  kick: string;
  other: string;
  pass: string;
  shoot: string;
  lob: string;
  through: string;
  sw: string;
  mod: string;
  sprint: string;
}

export function buttonNames(d: Device): ButtonNames {
  if (d.id === 'kb1') {
    return { kick: 'SPACE', other: 'SHIFT', pass: 'SPACE', shoot: 'E', lob: 'Q', through: 'R', sw: 'F', mod: 'C', sprint: 'SHIFT' };
  }
  if (d.id === 'kb2') {
    return { kick: 'ENTER', other: 'R-SHIFT', pass: '.', shoot: '/', lob: ',', through: 'L', sw: 'K', mod: 'J', sprint: 'R-SHIFT' };
  }
  return { kick: 'A', other: 'B', pass: 'A', shoot: 'X', lob: 'B', through: 'Y', sw: 'LB', mod: 'RB', sprint: 'RT' };
}

const PREVENT_DEFAULT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Slash', 'Enter', 'Quote', 'Comma', 'Period']);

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
  rx: number;
  ry: number;
  buttons: Record<Button, boolean>;
  start: boolean;
}

export function makeDevice(id: string, name: string, kind: Device['kind']): Device {
  return {
    id, name, kind, x: 0, y: 0, rx: 0, ry: 0,
    a: false, b: false, x2: false, y2: false, sw: false, mod: false, sprint: false, start: false,
    aPressed: false, aReleased: false, bPressed: false, xPressed: false, yPressed: false, swPressed: false, startPressed: false,
    left: false, right: false, up: false, down: false,
  };
}

export class Input {
  readonly devices = new Map<string, Device>();
  /** Button layout in use. Set from the settings. */
  scheme: Scheme = 'modern';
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
      const map = m[this.scheme];
      const btn = (k: Button) => down(map[k] ?? []);
      raw.push({
        id: m.id, name: m.name, kind: 'keyboard', x, y, rx: 0, ry: 0, start: this.keys.has('Escape'),
        buttons: { a: btn('a'), b: btn('b'), x2: btn('x2'), y2: btn('y2'), sw: btn('sw'), mod: btn('mod'), sprint: btn('sprint') },
      });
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
      let rx = pad.axes[2] ?? 0;
      let ry = pad.axes[3] ?? 0;
      if (Math.hypot(rx, ry) < 0.5) rx = ry = 0;
      const trigger = (i: number) => (pad.buttons[i]?.value ?? 0) > 0.3 || btn(i);
      const buttons: Record<Button, boolean> =
        this.scheme === 'modern'
          ? { a: btn(0), b: btn(1), x2: btn(2), y2: btn(3), sw: btn(4), mod: btn(5), sprint: trigger(7) }
          : { a: btn(0) || btn(2), b: btn(1) || btn(3), x2: false, y2: false, sw: false, mod: false, sprint: trigger(7) || btn(5) };
      raw.push({ id: `pad${pad.index}`, name: `PAD ${padNum}`, kind: 'gamepad', x, y, rx, ry, buttons, start: btn(9) });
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
      const k = r.buttons;
      d.aPressed = k.a && !d.a;
      d.aReleased = !k.a && d.a;
      d.bPressed = k.b && !d.b;
      d.xPressed = k.x2 && !d.x2;
      d.yPressed = k.y2 && !d.y2;
      d.swPressed = k.sw && !d.sw;
      d.startPressed = r.start && !d.start;
      d.a = k.a;
      d.b = k.b;
      d.x2 = k.x2;
      d.y2 = k.y2;
      d.sw = k.sw;
      d.mod = k.mod;
      d.sprint = k.sprint;
      d.start = r.start;
      d.x = r.x;
      d.y = r.y;
      d.rx = r.rx;
      d.ry = r.ry;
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
