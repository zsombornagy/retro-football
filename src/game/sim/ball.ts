import { AIR_K, BOUNCE, CX, CY, GRAVITY, ROLL_K } from '../config';
import type { Human } from './human';
import type { Player } from './player';

/**
 * The ball: a point with height. It is either at someone's feet (owner set,
 * and the match glues it there each step) or free, flying and rolling under
 * gravity, air drag and grass friction.
 */
export class Ball {
  x = CX;
  y = CY;
  /** Height above the grass. */
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  /** Position at the start of the step, used to find exactly where a line was crossed. */
  px = CX;
  py = CY;
  owner: Player | null = null;
  lastTouch: Player | null = null;
  /** The intended target of a pass in flight. */
  receiver: Player | null = null;
  /** The person who made the last kick, if any (pass-and-follow, first-time kicks). */
  kickedBy: Human | null = null;
  /** Aftertouch: the person who may still bend the ball, and for how long. */
  bender: Human | null = null;
  bendT = 0;
  /** Chipped or crossed: nobody but the receiver can trap it until it has come down. */
  lofted = false;
  /** Finesse shots curl sideways (px/s²) for a while. */
  curl = 0;
  curlT = 0;
  /** Being thrown back for a set piece: the restart moves it, not physics. */
  carried = false;
  /** Distance rolled, for the spinning-ball animation. */
  spin = 0;

  get speed(): number {
    return Math.hypot(this.vx, this.vy);
  }

  /** Puts a dead ball on a spot. */
  place(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.z = 0;
    this.vx = this.vy = this.vz = 0;
    this.owner = null;
    this.carried = false;
    this.receiver = null;
    this.bender = null;
    this.bendT = 0;
    this.lofted = false;
    this.curl = 0;
    this.curlT = 0;
  }

  /** Someone touched the ball: any pass, bend or flight plan is over. */
  touch(p: Player): void {
    this.lastTouch = p;
    this.receiver = null;
    this.bender = null;
  }

  /** Someone has it under control. */
  take(p: Player): void {
    this.touch(p);
    this.owner = p;
  }

  /** Where the ball will next touch the ground (its current spot if it is rolling). */
  landing(): [number, number] {
    if (this.z <= 0 && this.vz <= 0) return [this.x, this.y];
    const T = (this.vz + Math.sqrt(this.vz * this.vz + 2 * GRAVITY * Math.max(0, this.z))) / GRAVITY;
    const f = (1 - Math.exp(-AIR_K * T)) / AIR_K;
    return [this.x + this.vx * f, this.y + this.vy * f];
  }

  /**
   * Where a player at (x, y) should run to collect the ball: where it lands if
   * it is in the air, otherwise a little ahead of where it is rolling.
   */
  meetPoint(x: number, y: number): [number, number] {
    if (this.lofted || this.z > 4) return this.landing();
    const t = Math.min(Math.hypot(this.x - x, this.y - y) / 200, 0.8);
    return [this.x + this.vx * t, this.y + this.vy * t];
  }

  /**
   * One step of free flight or rolling. Air drag and rolling friction are
   * exponential, so they are exact for any step length.
   * Returns the impact speed if the ball bounced this step, else 0.
   */
  integrate(dt: number): number {
    let bounce = 0;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (this.z > 0 || this.vz > 0) {
      this.vz -= GRAVITY * dt;
      this.z += this.vz * dt;
      const f = Math.exp(-AIR_K * dt);
      this.vx *= f;
      this.vy *= f;
      if (this.z <= 0) {
        this.z = 0;
        if (this.vz < -70) {
          bounce = -this.vz;
          this.vz = -this.vz * BOUNCE;
          this.vx *= 0.85;
          this.vy *= 0.85;
        } else {
          this.vz = 0;
        }
      }
    } else {
      const f = Math.exp(-ROLL_K * dt);
      this.vx *= f;
      this.vy *= f;
      if (this.speed < 4) this.vx = this.vy = 0;
    }
    this.spin += this.speed * dt;
    return bounce;
  }
}
