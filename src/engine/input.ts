/**
 * Input: turns the keyboard (split into several "keyboard sets") and any number of
 * gamepads into a uniform list of devices. Every device looks like a gamepad:
 * a stick, a right stick and the buttons below, so the game never cares where
 * an input came from. What a button *does* is up to the game's control scheme.
 */

/** Abstract buttons, named after their position on a standard gamepad. */
export const BUTTONS = ['a', 'b', 'x', 'y', 'lb', 'rb', 'rt', 'start'] as const;
export type Button = (typeof BUTTONS)[number];
export type ButtonState = Record<Button, boolean>;

export interface Device {
  id: string;
  name: string;
  kind: 'keyboard' | 'gamepad';
  /** Count interruptions so a consumer can notice one even if it was paused. */
  disconnects: number;
  /** Movement, -1..1 on each axis (analog for gamepads). */
  x: number;
  y: number;
  /** Right stick (gamepads only). */
  rx: number;
  ry: number;
  /** Buttons held down now. */
  held: ButtonState;
  /** Buttons that went down / up on this simulation step. */
  pressed: ButtonState;
  released: ButtonState;
  /** Stick directions as menu presses, with key repeat. */
  nav: { left: boolean; right: boolean; up: boolean; down: boolean };
}

/** One part of the keyboard acting as one device. Values are KeyboardEvent.code lists. */
export interface KeyboardSet {
  id: string;
  name: string;
  up: string[];
  down: string[];
  left: string[];
  right: string[];
  buttons: Partial<Record<Button, string[]>>;
}

/** Combined menu controls: any device can drive the menus. */
export interface MenuInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  confirm: boolean;
  back: boolean;
  pause: boolean;
}

/** Standard Gamepad API button indices. */
const PAD_BUTTONS: Record<Button, number> = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, rt: 7, start: 9 };
const PAD_DPAD = { up: 12, down: 13, left: 14, right: 15 };

const PREVENT_DEFAULT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Slash', 'Enter', 'Quote', 'Comma', 'Period']);

const DEADZONE = 0.25;
const RIGHT_DEADZONE = 0.5;
const REPEAT_DELAY = 0.4;
const REPEAT_RATE = 0.1;

type Dir = 'left' | 'right' | 'up' | 'down';
const DIRS: readonly Dir[] = ['left', 'right', 'up', 'down'];

const noButtons = (): ButtonState => ({ a: false, b: false, x: false, y: false, lb: false, rb: false, rt: false, start: false });

export function makeDevice(id: string, name: string, kind: Device['kind']): Device {
  return {
    id, name, kind, disconnects: 0, x: 0, y: 0, rx: 0, ry: 0,
    held: noButtons(), pressed: noButtons(), released: noButtons(),
    nav: { left: false, right: false, up: false, down: false },
  };
}

/** Sets a device's buttons for this step, working out what was pressed and released. */
export function setButtons(d: Device, now: ButtonState): void {
  for (const k of BUTTONS) {
    d.pressed[k] = now[k] && !d.held[k];
    d.released[k] = !now[k] && d.held[k];
    d.held[k] = now[k];
  }
}

/** Short on-screen name for a key code: 'KeyF' -> 'F', 'ShiftRight' -> 'R-SHIFT'. */
export function keyLabel(code: string): string {
  const special: Record<string, string> = {
    Space: 'SPACE', Enter: 'ENTER', ShiftLeft: 'SHIFT', ShiftRight: 'R-SHIFT', Period: '.', Comma: ',', Slash: '/',
    ControlLeft: 'CTRL', ControlRight: 'R-CTRL', Escape: 'ESC', NumpadEnter: 'ENTER',
  };
  if (special[code]) return special[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `NUM${code.slice(6)}`;
  return code.toUpperCase();
}

export class Input {
  readonly devices = new Map<string, Device>();
  readonly menu: MenuInput = { up: false, down: false, left: false, right: false, confirm: false, back: false, pause: false };
  /** Which keys make up each keyboard device. The game can change these at any time. */
  keyboardSets: readonly KeyboardSet[] = [];
  private keys = new Set<string>();
  private pressedKeys = new Set<string>();
  private repeat = new Map<string, Record<Dir, number>>();
  /** Reuse a missing pad only while someone still holds its Device. */
  private missing = new Map<string, WeakRef<Device>>();

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (PREVENT_DEFAULT.has(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressedKeys.add(e.code);
      this.keys.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.keys.delete(e.code));
    target.addEventListener('blur', () => this.keys.clear());
  }

  /** Ordered list of current devices: keyboard sets first, then gamepads. */
  list(): Device[] {
    return [...this.devices.values()];
  }

  /** True on the step a raw key went down (used for a few global hotkeys). */
  keyPressed(code: string): boolean {
    return this.pressedKeys.has(code);
  }

  /** The label for a button on a device, e.g. 'SPACE' or 'LB'. */
  label(d: Device, b: Button): string {
    if (d.kind === 'gamepad') return b.toUpperCase();
    const set = this.keyboardSets.find((s) => s.id === d.id);
    const code = set?.buttons[b]?.[0];
    return code ? keyLabel(code) : '-';
  }

  poll(dt: number): void {
    const seen = new Set<string>();
    const update = (id: string, name: string, kind: Device['kind'], x: number, y: number, rx: number, ry: number, buttons: ButtonState) => {
      seen.add(id);
      let d = this.devices.get(id);
      if (!d) {
        d = this.missing.get(id)?.deref() ?? makeDevice(id, name, kind);
        this.devices.set(id, d);
      }
      d.name = name;
      d.x = x;
      d.y = y;
      d.rx = rx;
      d.ry = ry;
      setButtons(d, buttons);
      this.updateRepeat(d, dt);
    };

    const down = (codes: readonly string[] | undefined) => !!codes?.some((c) => this.keys.has(c));
    for (const s of this.keyboardSets) {
      let x = (down(s.right) ? 1 : 0) - (down(s.left) ? 1 : 0);
      let y = (down(s.down) ? 1 : 0) - (down(s.up) ? 1 : 0);
      if (x && y) {
        x *= Math.SQRT1_2;
        y *= Math.SQRT1_2;
      }
      const buttons = noButtons();
      for (const b of BUTTONS) buttons[b] = down(s.buttons[b]);
      buttons.start ||= this.keys.has('Escape');
      update(s.id, s.name, 'keyboard', x, y, 0, 0, buttons);
    }

    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    let padNum = 0;
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      padNum++;
      const btn = (i: number) => !!pad.buttons[i]?.pressed;
      let [x, y] = [pad.axes[0] ?? 0, pad.axes[1] ?? 0];
      const mag = Math.hypot(x, y);
      if (mag < DEADZONE) x = y = 0;
      else if (mag > 1) [x, y] = [x / mag, y / mag];
      // The d-pad overrides the stick.
      const dx = (btn(PAD_DPAD.right) ? 1 : 0) - (btn(PAD_DPAD.left) ? 1 : 0);
      const dy = (btn(PAD_DPAD.down) ? 1 : 0) - (btn(PAD_DPAD.up) ? 1 : 0);
      if (dx || dy) [x, y] = [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)];
      let [rx, ry] = [pad.axes[2] ?? 0, pad.axes[3] ?? 0];
      if (Math.hypot(rx, ry) < RIGHT_DEADZONE) rx = ry = 0;
      const buttons = noButtons();
      for (const b of BUTTONS) buttons[b] = btn(PAD_BUTTONS[b]);
      // Analogue trigger: count a half press.
      buttons.rt ||= (pad.buttons[PAD_BUTTONS.rt]?.value ?? 0) > 0.3;
      update(`pad${pad.index}`, `PAD ${padNum}`, 'gamepad', x, y, rx, ry, buttons);
    }
    for (const [id, ref] of this.missing) if (seen.has(id) || !ref.deref()) this.missing.delete(id);
    for (const [id, d] of this.devices) {
      if (seen.has(id)) continue;
      this.devices.delete(id);
      this.repeat.delete(id);
      if (d.kind === 'gamepad') {
        // Neutralise the original object without generating button releases.
        Object.assign(d, makeDevice(id, d.name, d.kind), { disconnects: d.disconnects + 1 });
        this.missing.set(id, new WeakRef(d));
      }
    }

    const all = this.list();
    const pads2 = all.filter((d) => d.kind === 'gamepad');
    const esc = this.pressedKeys.has('Escape');
    this.menu.up = all.some((d) => d.nav.up);
    this.menu.down = all.some((d) => d.nav.down);
    this.menu.left = all.some((d) => d.nav.left);
    this.menu.right = all.some((d) => d.nav.right);
    this.menu.confirm = all.some((d) => d.pressed.a) || pads2.some((d) => d.pressed.start);
    this.menu.back = esc || this.pressedKeys.has('Backspace') || pads2.some((d) => d.pressed.b);
    this.menu.pause = esc || pads2.some((d) => d.pressed.start);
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
        d.nav[k] = false;
        continue;
      }
      const now = was + dt;
      r[k] = now;
      if (was === 0) d.nav[k] = true;
      else if (now < REPEAT_DELAY) d.nav[k] = false;
      else if (was < REPEAT_DELAY) d.nav[k] = true;
      else d.nav[k] = Math.floor((now - REPEAT_DELAY) / REPEAT_RATE) > Math.floor((was - REPEAT_DELAY) / REPEAT_RATE);
    }
  }
}
