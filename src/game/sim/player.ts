import { PITCH_H, PITCH_W } from '../config';
import type { Kit, TeamData } from '../../data/teams';
import type { Human } from './human';
import type { CpuProfile } from './tuning';

export type Role = 'GK' | 'DEF' | 'MID' | 'FWD';
/**
 * run: normal control. slide: sliding tackle. lunge: standing tackle (a quick
 * step in with a leg out, then a moment to recover). dive: keeper diving.
 * down: on the floor, getting up.
 */
export type PlayerState = 'run' | 'slide' | 'lunge' | 'down' | 'dive';

/**
 * A place in the formation, in the team's own frame: lat is across the pitch
 * (0 = the team's left), depth is up the pitch from its own goal line (0..1).
 * The same numbers work for both teams and both halves.
 */
export interface Slot {
  lat: number;
  depth: number;
}

/** What a player looks like, apart from the kit. */
export interface Look {
  skin: string;
  hair: string;
}

export class Player {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  /** Desired velocity, set by the person or the AI controlling the player each step. */
  dvx = 0;
  dvy = 0;
  /** Facing direction (unit vector). */
  fx = 0;
  fy = 1;
  state: PlayerState = 'run';
  /** Time left in the current state (slide, dive, down). */
  stateT = 0;
  /** Can't touch the ball again until this runs out (just kicked it, just lost it). */
  kickCooldown = 0;
  /** Can't try to take the ball off someone until this runs out. */
  stealCooldown = 0;
  /** Running animation phase. */
  anim = 0;
  /** CPU decision timer: the AI only reconsiders when this runs out. */
  aiTimer = 0;
  /** Set-piece taker on the spot: can aim but not move. */
  locked = false;
  /** Goalkeeper holding the ball in his hands. */
  holding = false;
  human: Human | null = null;
  /** Made-up surname, for the commentators and the on-screen name. */
  name = '';
  /** Time left on a forward run asked for by a person ("make a run"). */
  runT = 0;
  /** Shown a yellow card: another one is a red. */
  booked = false;
  /** Got to the ball during the current slide tackle (anyone they hit afterwards is fair). */
  slideWon = false;
  /** The current lunge has already reached the ball (won it or not): one go per lunge. */
  lungeDone = false;
  /** Time left pressing the ball, asked for by a person (team press). */
  pressT = 0;
  /**
   * Sprint energy, 0..1. Each player has their own: switching to a fresh
   * teammate gives a fresh pair of legs. Drains while a person sprints with
   * this player and comes back otherwise.
   */
  stamina = 1;

  constructor(
    readonly team: Team,
    /** 0 = keeper, 1-4 defenders, 5-8 midfielders, 9-10 forwards. Shirt number is index + 1. */
    readonly index: number,
    readonly role: Role,
    readonly slot: Slot,
    readonly look: Look,
  ) {}

  get isGK(): boolean {
    return this.role === 'GK';
  }

  /** Free to act: not sliding, diving or lying on the floor. */
  get upright(): boolean {
    return this.state === 'run';
  }
}

export class Team {
  readonly players: Player[] = [];
  readonly humans: Human[] = [];
  score = 0;

  constructor(
    /** 0 = home, 1 = away. */
    readonly side: 0 | 1,
    readonly data: TeamData,
    readonly kit: Kit,
    /** +1: own goal at the top (y = 0), attacking down the screen. -1: the reverse. Swaps at half time. */
    public attackDir: 1 | -1,
    readonly cpu: CpuProfile,
  ) {}

  get goalY(): number {
    return this.attackDir > 0 ? 0 : PITCH_H;
  }

  get attackGoalY(): number {
    return this.attackDir > 0 ? PITCH_H : 0;
  }

  /** Better rated teams are a touch quicker. */
  get pace(): number {
    return 0.97 + this.data.rating * 0.01;
  }

  get outfield(): Player[] {
    return this.players.filter((p) => !p.isGK);
  }

  get keeper(): Player {
    return this.players[0];
  }

  /** Team frame (lat 0..1 across, depth 0..1 from own goal) to world x / y. */
  worldX(lat: number): number {
    return this.attackDir > 0 ? lat * PITCH_W : (1 - lat) * PITCH_W;
  }

  worldY(depth: number): number {
    return this.attackDir > 0 ? depth * PITCH_H : (1 - depth) * PITCH_H;
  }

  /** World to team frame. */
  latOf(x: number): number {
    return this.attackDir > 0 ? x / PITCH_W : 1 - x / PITCH_W;
  }

  depthOf(y: number): number {
    return this.attackDir > 0 ? y / PITCH_H : 1 - y / PITCH_H;
  }

  /** How far (y, world px) a point is towards the goal we attack, from a reference y. */
  ahead(y: number, fromY: number): number {
    return (y - fromY) * this.attackDir;
  }
}
