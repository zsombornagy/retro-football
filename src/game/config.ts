/**
 * World geometry and physics constants.
 *
 * Coordinates are in world pixels. The pitch is vertical: goals are at the top
 * (y = 0) and bottom (y = PITCH_H), x runs from the left touchline (0) to the
 * right one (PITCH_W). z is height above the grass, drawn as an upward offset.
 * Gameplay feel (reach, charge times, CPU levels) lives in sim/tuning.ts.
 */

// Screen: a low "retro" resolution, scaled up with crisp pixels.
export const VIEW_W = 320;
export const VIEW_H = 240;

// Pitch.
export const PITCH_W = 560;
export const PITCH_H = 880;
export const CX = PITCH_W / 2;
export const CY = PITCH_H / 2;
/** Grass and stands drawn around the pitch. The camera and the ball stay inside it. */
export const MARGIN = 56;

// Markings and goals.
export const GOAL_HALF = 34; // half the width of the goal mouth
export const GOAL_DEPTH = 12;
export const CROSSBAR = 20; // height of the crossbar
export const BOX_DEPTH = 120; // penalty area
export const BOX_HALF = 150;
export const SIX_DEPTH = 40;
export const SIX_HALF = 64;
export const PEN_SPOT = 85;
export const CENTER_R = 64;

// Physics.
export const GRAVITY = 600; // px/s²
export const ROLL_K = 0.95; // exponential rolling friction on the ground, 1/s
export const AIR_K = 0.25; // air drag, 1/s
export const BOUNCE = 0.45; // vertical speed kept on a bounce
export const BASE_SPEED = 100; // player run speed, px/s

/** The fixed simulation step: 60 steps per second. */
export const STEP = 1 / 60;

/** Marker colours for player 1-4. */
export const HUMAN_COLORS = ['#ff5a5a', '#5ad7ff', '#ffe45a', '#7dff6a'];
