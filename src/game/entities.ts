import { AIR_K, CX, CY, GRAVITY, PITCH_H, PITCH_W, ROLL_K } from '../core/constants';
import type { Device } from '../core/input';
import type { Kit, TeamData } from '../data/teams';

export type Role = 'GK' | 'DEF' | 'MID' | 'FWD';
export type PlayerState = 'run' | 'slide' | 'down' | 'dive';

/** How a computer-controlled team plays. Picked from the CPU difficulty level. */
export interface Tuning {
  name: string;
  speed: number; // multiplier on run speed
  shotError: number; // 0 = perfect aim
  steal: number; // chance per tackle attempt
  slideRate: number; // sliding tackles per second when close
  keeper: number; // keeper catching skill
  reaction: number; // multiplier on decision delay
  passiness: number; // how often players choose to pass
  dodge: number; // how hard a dribbler swerves away from defenders
}

/** A modern-scheme action that can be charged by holding its button. */
export type Action = 'pass' | 'shoot' | 'lob' | 'through';

/** A person holding a controller, steering one outfield player at a time. */
export class Human {
  player: Player | null = null;
  charging = false;
  charge = 0;
  switchLock = 0;
  aBuffer = 0; // remembers a recent kick press for first-time shots and headers
  /** Modern scheme: which action is being charged, and a press remembered for a first-time kick. */
  action: Action | null = null;
  buffered: Action | null = null;
  bufferT = 0;
  /** Sprint energy, 0..1. Drains while sprinting and comes back while not. */
  stamina = 1;
  sprinting = false;
  /** Right-stick flick needs to return to centre before the next one counts. */
  flickReady = true;
  tackleCooldown = 0;

  constructor(
    readonly device: Device,
    readonly num: number,
    readonly color: string,
    readonly team: Team,
  ) {}
}

export class Player {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  /** Desired velocity, set by human or AI control each step. */
  dvx = 0;
  dvy = 0;
  /** Facing direction (unit vector). */
  fx = 0;
  fy = 1;
  state: PlayerState = 'run';
  stateT = 0;
  kickCooldown = 0;
  stealCooldown = 0;
  anim = 0;
  aiTimer = 0;
  /** Set-piece taker waiting to kick: can aim but not move. */
  locked = false;
  /** Goalkeeper holding the ball in his hands. */
  holding = false;
  human: Human | null = null;
  /** Made-up surname, for the commentators and the on-screen name. */
  name = '';
  /** Time left on a forward run asked for by a person ("make a run"). */
  runT = 0;
  /** Time left pressing the ball, asked for by a person (team press). */
  pressT = 0;

  constructor(
    readonly team: Team,
    readonly index: number,
    readonly role: Role,
    /** Formation slot: lateral position (0..1) and depth from own goal (0..1). */
    readonly homeX: number,
    readonly homeN: number,
    readonly skin: string,
    readonly hair: string,
  ) {}

  get isGK(): boolean {
    return this.role === 'GK';
  }
}

export class Team {
  readonly players: Player[] = [];
  readonly humans: Human[] = [];
  score = 0;

  constructor(
    readonly side: 0 | 1,
    readonly data: TeamData,
    readonly kit: Kit,
    /** +1: own goal at y = 0, attacking down the screen. -1: the reverse. */
    public dir: 1 | -1,
    readonly tuning: Tuning,
  ) {}

  get goalY(): number {
    return this.dir > 0 ? 0 : PITCH_H;
  }

  get attackGoalY(): number {
    return this.dir > 0 ? PITCH_H : 0;
  }

  get speedMul(): number {
    return 0.97 + this.data.rating * 0.01;
  }

  /** Formation coordinates (lateral 0..1, depth from own goal 0..1) to world. */
  wx(lat: number): number {
    return this.dir > 0 ? lat * PITCH_W : (1 - lat) * PITCH_W;
  }

  wy(n: number): number {
    return this.dir > 0 ? n * PITCH_H : (1 - n) * PITCH_H;
  }

  /** World y to depth from own goal (0..1). */
  ny(y: number): number {
    return this.dir > 0 ? y / PITCH_H : 1 - y / PITCH_H;
  }
}

export class Ball {
  x = CX;
  y = CY;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  /** Position at the start of the step, used to find where lines were crossed. */
  px = CX;
  py = CY;
  owner: Player | null = null;
  lastTouch: Player | null = null;
  /** The intended target of a pass in flight. */
  receiver: Player | null = null;
  /** The human who made the last kick, if any. */
  passHuman: Human | null = null;
  /** Aftertouch: the human who may still bend the ball, and for how long. */
  atHuman: Human | null = null;
  atT = 0;
  /** Chipped or crossed: nobody can trap it until it has come down. */
  lofted = false;
  /** Finesse shots bend sideways (px/s²) for a while. */
  curl = 0;
  curlT = 0;
  spin = 0;

  /** Where the ball will next touch the ground (its current spot if it is rolling). */
  landing(): [number, number] {
    if (this.z <= 0 && this.vz <= 0) return [this.x, this.y];
    const T = (this.vz + Math.sqrt(this.vz * this.vz + 2 * GRAVITY * Math.max(0, this.z))) / GRAVITY;
    const f = (1 - Math.exp(-AIR_K * T)) / AIR_K;
    return [this.x + this.vx * f, this.y + this.vy * f];
  }

  place(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.z = 0;
    this.vx = this.vy = this.vz = 0;
    this.owner = null;
    this.receiver = null;
    this.atHuman = null;
    this.atT = 0;
    this.lofted = false;
    this.curl = 0;
    this.curlT = 0;
  }

  /** Free flight / rolling. Returns the impact speed if the ball bounced this step. */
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
          this.vz = -this.vz * 0.45;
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
      if (Math.hypot(this.vx, this.vy) < 4) this.vx = this.vy = 0;
    }
    this.spin += Math.hypot(this.vx, this.vy) * dt;
    return bounce;
  }
}
