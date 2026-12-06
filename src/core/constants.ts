// Screen: a low "retro" resolution that is scaled up with crisp pixels.
export const VIEW_W = 320;
export const VIEW_H = 240;

// Pitch geometry in world pixels. The pitch is vertical: goals are at the top (y = 0)
// and bottom (y = PITCH_H). z is height above the ground, drawn as an upward offset.
export const PITCH_W = 560;
export const PITCH_H = 880;
export const CX = PITCH_W / 2;
export const CY = PITCH_H / 2;
export const MARGIN = 56; // grass + stands drawn around the pitch

export const GOAL_HALF = 34; // half the width of the goal mouth
export const GOAL_DEPTH = 12;
export const CROSSBAR = 20; // height of the crossbar
export const BOX_DEPTH = 120; // penalty area
export const BOX_HALF = 150;
export const SIX_DEPTH = 40;
export const SIX_HALF = 64;
export const PEN_SPOT = 85;
export const CENTER_R = 64;

// Physics
export const GRAVITY = 600;
export const ROLL_K = 0.95; // exponential rolling friction on the ground
export const AIR_K = 0.25; // air drag
export const BASE_SPEED = 100; // player run speed, px/s

export const STEP = 1 / 60; // fixed simulation step

export const HUMAN_COLORS = ['#ff5a5a', '#5ad7ff', '#ffe45a', '#7dff6a'];
