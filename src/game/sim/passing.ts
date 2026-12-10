import { clamp, dist, norm } from '../../engine/math';
import { CX, GOAL_HALF } from '../config';
import type { Match } from './match';
import type { Player } from './player';

/** What a pass is looking for. */
export interface PassOptions {
  /** Only teammates within a cone around this direction (cos of the half-angle). */
  dirX?: number;
  dirY?: number;
  cone?: number;
  minDist?: number;
  maxDist: number;
  /** Bonus per pixel the target is further up the pitch. */
  forward: number;
  /** A person's pass: the stick direction matters most, so passes go where they point. */
  assist?: boolean;
}

/**
 * The best teammate to pass to. Each candidate gets a score: how well they line
 * up with the wanted direction, how far forward they are, how much space they
 * have, and how many opponents stand in the passing lane.
 */
export function findPassTarget(m: Match, p: Player, o: PassOptions): Player | null {
  let best: Player | null = null;
  let bestS = -Infinity;
  const opps = m.other(p.team).players;
  for (const q of p.team.players) {
    if (q === p || q.isGK || !q.upright) continue;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < (o.minDist ?? 30) || d > o.maxDist) continue;
    let s = 0;
    if (o.dirX !== undefined && o.dirY !== undefined) {
      const c = (dx * o.dirX + dy * o.dirY) / d;
      if (c < (o.cone ?? 0.6)) continue;
      s += c * (o.assist ? 260 : 150);
    }
    s += dy * p.team.attackDir * o.forward - d * (o.assist ? 0.22 : 0.12);
    let open = 80;
    let blocked = 0;
    for (const e of opps) {
      open = Math.min(open, dist(e.x, e.y, q.x, q.y));
      // Opponents close to the line of the pass, between passer and receiver.
      const t = ((e.x - p.x) * dx + (e.y - p.y) * dy) / (d * d);
      if (t > 0.05 && t < 0.95 && dist(p.x + dx * t, p.y + dy * t, e.x, e.y) < 10) blocked++;
    }
    s += o.assist ? Math.min(open, 40) * 0.4 - blocked * 20 : Math.min(open, 60) * 0.8 - blocked * 50;
    if (s > bestS) {
      bestS = s;
      best = q;
    }
  }
  return best;
}

/** The teammate a person's pass in this direction goes to (also drawn as the target ring). */
export function assistedTarget(m: Match, p: Player, dx: number, dy: number): Player | null {
  return findPassTarget(m, p, { dirX: dx, dirY: dy, cone: 0.3, maxDist: 360, forward: 0, assist: true });
}

/** Nudges a shot that is just off target into the goal mouth. */
export function aimAssist(p: Player, fx: number, fy: number): [number, number] {
  const gy = p.team.attackGoalY;
  const dy = gy - p.y;
  if (Math.abs(dy) > 300 || fy * dy <= 0) return [fx, fy];
  const xHit = p.x + (fx / fy) * dy;
  if (Math.abs(xHit - CX) > GOAL_HALF + 24) return [fx, fy];
  const x = clamp(xHit, CX - GOAL_HALF + 5, CX + GOAL_HALF - 5);
  return norm(x - p.x, dy);
}
