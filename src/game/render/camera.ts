import { approach, clamp } from '../../engine/math';
import { MARGIN, PITCH_H, PITCH_W, VIEW_H, VIEW_W } from '../config';
import type { Ball } from '../sim/ball';

/**
 * Follows the ball, looking a little ahead of where it is going, and eases
 * towards it so the view never jerks. It stops at the edge of the stadium.
 * The camera is presentation only: the simulation doesn't know about it.
 */
export class Camera {
  x = PITCH_W / 2;
  y = PITCH_H / 2;

  /** Jumps straight to the ball (a new match). */
  snap(b: Ball): void {
    this.x = b.x;
    this.y = b.y;
    this.clampToStadium();
  }

  follow(b: Ball, dt: number): void {
    const tx = b.x + b.vx * 0.3;
    const ty = b.y - b.z + b.vy * 0.3;
    const k = approach(5, dt);
    this.x += (tx - this.x) * k;
    this.y += (ty - this.y) * k;
    this.clampToStadium();
  }

  /** World position of the screen's top-left pixel, rounded so pixels stay crisp. */
  origin(shakeX = 0, shakeY = 0): [number, number] {
    return [Math.round(this.x + shakeX - VIEW_W / 2), Math.round(this.y + shakeY - VIEW_H / 2)];
  }

  private clampToStadium(): void {
    this.x = clamp(this.x, VIEW_W / 2 - MARGIN, PITCH_W + MARGIN - VIEW_W / 2);
    this.y = clamp(this.y, VIEW_H / 2 - MARGIN, PITCH_H + MARGIN - VIEW_H / 2);
  }
}
