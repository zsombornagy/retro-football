import type { Device } from '../../engine/input';
import type { Player, Team } from './player';

/** A modern-scheme action that is charged by holding its button. */
export type Action = 'pass' | 'shoot' | 'lob' | 'through';

/**
 * A person holding a controller. They steer one outfield player at a time;
 * the match moves them to the most useful player as play goes on.
 */
export class Human {
  player: Player | null = null;
  /** Last device interruption handled by the controls. */
  disconnects = 0;
  /** A kick being powered up by holding a button, and for how long it has been held. */
  charging = false;
  charge = 0;
  /** Modern scheme: which action is being charged. */
  action: Action | null = null;
  /** Modern scheme: an action pressed just before the ball arrived, kept briefly for a first-time kick. */
  queued: Action | null = null;
  queuedT = 0;
  /** Time since kick was last pressed, for first-time kicks and headers (classic scheme). */
  kickBuffer = 0;
  /** Sprinting this step (uses up the player's stamina, see Player.stamina). */
  sprinting = false;
  /** No automatic player change for a moment after a manual one. */
  switchCooldown = 0;
  tackleCooldown = 0;
  /** A right-stick flick has to return to the centre before the next one counts. */
  flickReady = true;

  constructor(
    readonly device: Device,
    /** 1-based, as shown on screen (P1, P2...). */
    readonly number: number,
    readonly color: string,
    readonly team: Team,
  ) {}

  /** Drops any kick being charged or queued. */
  cancelKick(): void {
    this.charging = false;
    this.action = null;
  }
}
