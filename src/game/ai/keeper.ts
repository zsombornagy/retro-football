import { clamp, dist, nearest, norm } from '../../engine/math';
import { CROSSBAR, CX, GOAL_HALF } from '../config';
import { lobTo, passTo } from '../sim/kicks';
import type { Match } from '../sim/match';
import { runTo } from '../sim/movement';
import { findPassTarget } from '../sim/passing';
import type { Player } from '../sim/player';
import { inBox } from '../sim/referee';

/**
 * The goalkeeper (always computer-controlled). He stands on the line between
 * the ball and the middle of his goal, further out the further away the ball
 * is; dives across when a shot is coming; rushes out at loose balls and
 * dribblers in his box; and distributes the ball once he has it.
 */
export function keeper(m: Match, p: Player, dt: number): void {
  const t = p.team;
  const b = m.ball;
  const gy = t.goalY;
  const dir = t.attackDir;

  if (b.owner === p) {
    p.dvx = p.dvy = 0;
    [p.fx, p.fy] = [0, dir];
    p.aiTimer -= dt;
    if (p.aiTimer <= 0) distribute(m, p);
    return;
  }
  if (m.phase === 'goal' || m.phase === 'break') {
    runTo(m, p, CX, gy + dir * 8, 0.5);
    return;
  }

  // Stand on the line between the ball and the middle of the goal.
  const [ux, uy] = norm(b.x - CX, b.y - gy);
  const dB = dist(b.x, b.y, CX, gy);
  const depth = clamp(dB * 0.08, 5, 22);
  let tx = clamp(CX + ux * depth * 1.4, CX - GOAL_HALF - 4, CX + GOAL_HALF + 4);
  let ty = gy + Math.abs(uy) * depth * dir;

  // A shot is coming: get across, and dive if it's late.
  if (!b.owner && b.vy * dir < -80) {
    const tt = (p.y - b.y) / b.vy;
    if (tt > 0 && tt < 1.2) {
      const px = b.x + b.vx * tt;
      if (Math.abs(px - CX) < GOAL_HALF + 14) {
        tx = clamp(px, CX - GOAL_HALF - 6, CX + GOAL_HALF + 6);
        ty = p.y;
        const gap = px - p.x;
        if (tt < 0.32 && Math.abs(gap) > 6 && p.upright && b.z < CROSSBAR + 4) {
          const skill = t.cpu.keeper;
          p.state = 'dive';
          p.stateT = 0.45;
          // Not every dive is perfect: weaker keepers mistime more often.
          p.vx = clamp(gap / Math.max(tt, 0.12), -210, 210) * m.rng.range(0.3 + 0.5 * skill, 1.05);
          p.vy = 0;
          p.fx = Math.sign(gap);
          p.fy = 0;
          return;
        }
      }
    }
  }

  // Rush out for loose balls in the box, and close down anyone dribbling towards goal.
  if (m.phase === 'play' && (!b.owner || b.owner.team !== t) && inBox(t, b.x, b.y)) {
    const closest = nearest(m.players, b.x, b.y);
    const attackerClose = !!b.owner && dist(b.x, b.y, CX, gy) < 150;
    if (attackerClose || closest === p || dist(p.x, p.y, b.x, b.y) < 40) {
      // Head for where the ball is going, not where it is.
      tx = b.x + b.vx * 0.3;
      ty = b.y + b.vy * 0.3;
    }
  }
  runTo(m, p, tx, ty, 1);
  if (Math.hypot(p.dvx, p.dvy) < 1) [p.fx, p.fy] = norm(b.x - p.x, b.y - p.y);
}

/** Keeper with the ball (or taking a goal kick): roll it short, or kick it long. */
export function distribute(m: Match, p: Player): void {
  const q = findPassTarget(m, p, { minDist: 40, maxDist: 300, forward: 0.6 });
  if (q && dist(p.x, p.y, q.x, q.y) < 180 && m.rng.chance(0.6)) passTo(m, p, q);
  else if (q) lobTo(m, p, q.x + q.vx * 0.5, q.y + q.vy * 0.5, null, q);
  else lobTo(m, p, p.team.worldX(m.rng.range(0.2, 0.8)), p.team.worldY(0.5));
}
