import type { Button, Device, KeyboardSet } from '../../engine/input';
import type { Human } from '../sim/human';
import type { Match } from '../sim/match';
import type { Player } from '../sim/player';
import { classic } from './classic';
import { modern } from './modern';

export type SchemeId = 'modern' | 'classic';

/**
 * A control scheme: what the buttons do. Movement with the stick, switching
 * player and receiving passes are shared (human-control.ts); a scheme maps
 * button presses to football actions, and says how to describe them on screen.
 * Add a scheme by implementing this and listing it in SCHEMES.
 */
export interface ControlScheme {
  readonly id: SchemeId;
  /** Shown in Options. */
  readonly name: string;
  readonly description: string;
  /** Which keys make up each keyboard player in this scheme. */
  readonly keyboard: readonly KeyboardSet[];
  /** The button that confirms "ready" in menus, and what it is called in this scheme. */
  readonly primary: { button: Button; name: string };
  /** The change-player button (it does something else when you have the ball). */
  readonly switchButton: Button;
  /** Was the change-player button pressed this step? */
  switchPressed(d: Device): boolean;
  /** Chance per try that a person takes the ball just by running into a dribbler. */
  readonly bumpSteal: number;
  /** Is the sprint button held? */
  sprint(d: Device): boolean;
  /** Was a kick button pressed this step? (Kept briefly for first-time kicks and headers.) */
  kickPressed(d: Device): boolean;
  /** Without the ball: is the person asking their player to chase it automatically? */
  chase(d: Device): boolean;
  /** Each step, after movement: buttons to actions, with and without the ball. */
  act(m: Match, h: Human, p: Player, dt: number): void;
  /** The ball just arrived at the feet of this person's player. */
  onReceive(m: Match, h: Human, p: Player): void;
  /** What each button does right now, for the hint bar. `label` names a button on this person's device. */
  hint(m: Match, h: Human, label: (b: Button) => string): string;
}

export const SCHEMES: Record<SchemeId, ControlScheme> = { modern, classic };
