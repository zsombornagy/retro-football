import type { KeyboardSet } from '../../engine/input';

/**
 * The keyboard is split in two so two people can share it: WASD on the left,
 * the arrow keys on the right. Each scheme binds keys to gamepad-style buttons.
 */

const WASD = { id: 'kb1', name: 'KEYS WASD', up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'] };
const ARROWS = { id: 'kb2', name: 'KEYS ARROWS', up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] };

/** Modern: a = pass, x = shoot, b = lob, y = through ball, lb = switch, rb = finesse, rt = sprint. */
export const MODERN_KEYS: readonly KeyboardSet[] = [
  { ...WASD, buttons: { a: ['Space'], x: ['KeyE'], b: ['KeyQ'], y: ['KeyR'], lb: ['KeyF'], rb: ['KeyC'], rt: ['ShiftLeft'] } },
  {
    ...ARROWS,
    buttons: {
      a: ['Period', 'Enter', 'Numpad0'],
      x: ['Slash', 'Numpad1'],
      b: ['Comma', 'Numpad2'],
      y: ['KeyL', 'Numpad3'],
      lb: ['KeyK', 'Numpad4'],
      rb: ['KeyJ', 'Numpad5'],
      rt: ['ShiftRight'],
    },
  },
];

/** Classic: a = kick, b = switch / high ball. Each has a spare key for comfort. */
export const CLASSIC_KEYS: readonly KeyboardSet[] = [
  { ...WASD, buttons: { a: ['Space', 'KeyF'], b: ['ShiftLeft', 'KeyG'] } },
  { ...ARROWS, buttons: { a: ['Enter', 'NumpadEnter', 'Numpad0', 'Period', 'KeyL'], b: ['ShiftRight', 'Numpad1', 'Slash', 'KeyK'] } },
];
