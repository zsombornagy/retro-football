import { clamp } from '../../engine/math';
import { BOX_DEPTH, BOX_HALF, CROSSBAR, CX, GOAL_HALF, PITCH_H, PITCH_W, SIX_DEPTH, SIX_HALF } from '../config';
import { goalScored } from './flow';
import type { Match } from './match';
import type { Team } from './player';
import { startRestart, tryRetake } from './restarts';

/**
 * The referee: watches the lines. Decides goals, throw-ins, corners and goal
 * kicks, and bounces the ball off the posts and crossbar.
 */

/** Is (x, y) inside the penalty area in front of team t's goal? */
export function inBox(t: Team, x: number, y: number): boolean {
  return Math.abs(y - t.goalY) < BOX_DEPTH && Math.abs(x - CX) < BOX_HALF;
}

export function checkBallOut(m: Match): void {
  const b = m.ball;
  if (b.y < 0 && b.py >= 0) crossGoalLine(m, 0, -1);
  else if (b.y > PITCH_H && b.py <= PITCH_H) crossGoalLine(m, PITCH_H, 1);
  else if (b.x < 0 || b.x > PITCH_W) throwIn(m, b.x < 0 ? 0 : PITCH_W);
}

/** The ball crossed a goal line this step, s = -1 at the top, +1 at the bottom. */
function crossGoalLine(m: Match, lineY: number, s: number): void {
  const b = m.ball;
  // Where exactly it crossed, interpolated between last step and this one.
  const t = (lineY - b.py) / (b.y - b.py || 1);
  const xAt = b.px + (b.x - b.px) * t;
  const left = CX - GOAL_HALF;
  const right = CX + GOAL_HALF;
  const bounceBack = (k: number) => {
    b.owner = null;
    b.y = lineY - s;
    b.vy = -b.vy * k;
    m.emit({ type: 'post', x: b.x, y: lineY, speed: Math.abs(b.vy) });
  };
  // A post: it bounces back and a little to the side.
  if (b.z < CROSSBAR && (Math.abs(xAt - left) < 2 || Math.abs(xAt - right) < 2)) {
    bounceBack(0.6);
    const post = xAt < CX ? left : right;
    b.vx += (xAt < post ? -1 : 1) * 30;
    return;
  }
  if (Math.abs(xAt - CX) < GOAL_HALF) {
    if (b.z < CROSSBAR) {
      goalScored(m, m.teams.find((tm) => tm.attackGoalY === lineY)!);
      return;
    }
    // The crossbar.
    if (b.z < CROSSBAR + 3) {
      bounceBack(0.5);
      b.vz = Math.abs(b.vz) * 0.3 + 30;
      return;
    }
  }
  if (tryRetake(m, lineY === 0 ? 'top' : 'bottom')) return;
  const defending = m.teams.find((tm) => tm.goalY === lineY)!;
  const attacking = m.other(defending);
  b.owner = null;
  const last = b.lastTouch;
  if (last && last.team === attacking && b.speed > 200) m.emit({ type: 'miss', x: xAt, y: lineY, height: b.z, team: attacking });
  if (last && last.team === defending) {
    startRestart(m, 'corner', attacking, xAt < CX ? 2 : PITCH_W - 2, lineY === 0 ? 2 : PITCH_H - 2);
  } else {
    startRestart(m, 'goalkick', defending, CX + (xAt < CX ? -1 : 1) * SIX_HALF * 0.5, lineY - s * SIX_DEPTH);
  }
}

function throwIn(m: Match, lineX: number): void {
  if (tryRetake(m, lineX <= 0 ? 'left' : 'right')) return;
  const b = m.ball;
  const last = b.lastTouch;
  const team = last ? m.other(last.team) : m.teams[0];
  startRestart(m, 'throwin', team, lineX, clamp(b.y, 6, PITCH_H - 6));
}

/** Announces an attacker reaching the box with the ball (for the commentators). */
export function checkChance(m: Match): void {
  const o = m.ball.owner;
  if (!o) return;
  if (o.isGK) {
    m.chanceFor = null;
    return;
  }
  if (inBox(m.other(o.team), o.x, o.y)) {
    if (m.chanceFor !== o) {
      m.chanceFor = o;
      m.emit({ type: 'chance', x: o.x, y: o.y, player: o });
    }
  } else if (m.chanceFor === o) {
    m.chanceFor = null;
  }
}
