import type { Role, Slot } from './player';

/**
 * Gameplay feel: every number a designer would want to tweak, in one place.
 * Physics constants and pitch geometry are in config.ts.
 */

/** How a computer-controlled team plays. One per CPU difficulty level. */
export interface CpuProfile {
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

export const CPU_LEVELS: readonly CpuProfile[] = [
  { name: 'EASY', speed: 0.76, shotError: 0.75, steal: 0.04, slideRate: 0.12, keeper: 0.62, reaction: 2.0, passiness: 0.15, dodge: 0.3 },
  { name: 'NORMAL', speed: 0.84, shotError: 0.5, steal: 0.07, slideRate: 0.35, keeper: 0.74, reaction: 1.45, passiness: 0.25, dodge: 0.55 },
  { name: 'HARD', speed: 0.92, shotError: 0.3, steal: 0.12, slideRate: 0.8, keeper: 0.85, reaction: 1.0, passiness: 0.32, dodge: 0.95 },
];

/** The computer teammates of people: helpful, with a good keeper, whatever the CPU level. */
export const TEAMMATES: CpuProfile = { name: 'TEAMMATES', speed: 0.9, shotError: 0.35, steal: 0.11, slideRate: 0.5, keeper: 0.86, reaction: 1.1, passiness: 0.3, dodge: 0.8 };

/** 4-4-2, in each team's own frame (see Slot). */
export const FORMATION: ReadonlyArray<{ role: Role } & Slot> = [
  { role: 'GK', lat: 0.5, depth: 0.02 },
  { role: 'DEF', lat: 0.14, depth: 0.18 }, { role: 'DEF', lat: 0.38, depth: 0.15 }, { role: 'DEF', lat: 0.62, depth: 0.15 }, { role: 'DEF', lat: 0.86, depth: 0.18 },
  { role: 'MID', lat: 0.14, depth: 0.4 }, { role: 'MID', lat: 0.38, depth: 0.35 }, { role: 'MID', lat: 0.62, depth: 0.35 }, { role: 'MID', lat: 0.86, depth: 0.4 },
  { role: 'FWD', lat: 0.4, depth: 0.58 }, { role: 'FWD', lat: 0.6, depth: 0.58 },
];

/** How deep each line stands at a kick-off. */
export const KICKOFF_DEPTH: Record<Role, number> = { GK: 0.02, DEF: 0.16, MID: 0.32, FWD: 0.44 };


// ------------------------------------------------------------ people's controls

/** Classic scheme: a press shorter than this is a pass, longer is a shot. */
export const TAP_TIME = 0.15;
/** Holding a kick button longer than this gives full power. */
export const MAX_CHARGE = 0.55;
/** Seconds after a person's kick during which the stick bends the ball. */
export const AFTERTOUCH = 0.5;
/** Sprint speed multiplier, and stamina used / regained per second. */
export const SPRINT = 1.3;
export const STAMINA_DRAIN = 0.22;
export const STAMINA_REGAIN = 0.12;
/** Finesse shots are this much slower than a normal shot, but curl in. */
export const FINESSE = 0.75;

// ------------------------------------------------------------ touches

/** How close a player has to be to take a loose ball. People get a little extra help. */
export const REACH_HUMAN = 10;
export const REACH_CPU = 8;
export const REACH_RECEIVER = 12;
/** A pass going faster than this can only be cut out by a player right in its path. */
export const TRAP_SPEED = 260;
/** Faster than this, a ball ricochets off a player instead of being controlled. */
export const CONTROL_SPEED = 400;

// ------------------------------------------------------------ set pieces

// ------------------------------------------------------------ fouls

/** Chance a slide that takes a player from behind wins the ball cleanly anyway. */
/** Standing tackle: burst speed, how long the burst lasts, then the stumble after it. */
export const LUNGE_SPEED = 260;
export const LUNGE_TIME = 0.2;
export const LUNGE_RECOVER = 0.18;
/** Chance a lunge that reaches the ball wins it. */
export const LUNGE_WIN = 0.65;
export const BEHIND_CLEAN = 0.8;
/** Yellow card chances: a foul from behind, and any other foul. */
export const FOUL_YELLOW_BEHIND = 0.28;
export const FOUL_YELLOW_OTHER = 0.06;
/** Chance that bringing down an attacker clean through on goal is a red (otherwise a yellow). */
export const FOUL_RED_CHANCE = 0.35;
/** Only a slide into a player this close to the ball is a foul; further away it's just a collision. */
export const FOUL_BALL_RANGE = 22;

/** Opponents must stand this far from a set piece. */
export const SET_PIECE_DISTANCE = 40;
/** A throw-in or corner that goes back out over its own line, untouched, within this many seconds is retaken. */
export const RETAKE_WINDOW = 2.5;
/** Minimum share of a throw's speed that goes into the pitch, so it can't go along or behind the line. */
export const THROW_IN_MIN_INWARD = 0.35;
