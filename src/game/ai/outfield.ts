import { clamp, dist, norm } from '../../engine/math';
import { BOX_HALF, CX, GOAL_HALF, PITCH_W } from '../config';
import { lobTo, passTo, shoot } from '../sim/kicks';
import type { Match } from '../sim/match';
import { runTo, speedOf } from '../sim/movement';
import { findPassTarget } from '../sim/passing';
import type { Player } from '../sim/player';
import { startSlide } from '../sim/touches';

/** Go for the ball: to where it lands, or a little ahead of it, and slide in now and then. */
export function chase(m: Match, p: Player, dt: number): void {
  const b = m.ball;
  const d = dist(p.x, p.y, b.x, b.y);
  if (!b.owner && (b.lofted || b.z > 4)) {
    const [lx, ly] = b.landing();
    runTo(m, p, lx, ly, 1);
  } else {
    const t = Math.min(d / speedOf(m, p), 1) * 0.8;
    runTo(m, p, b.x + b.vx * t, b.y + b.vy * t, 1);
  }
  const o = b.owner;
  if (o && o.team !== p.team && !o.holding && d < 16 && d > 5 && m.rng.chance(p.team.cpu.slideRate * dt)) {
    [p.fx, p.fy] = norm(b.x - p.x, b.y - p.y);
    startSlide(m, p);
  }
}

/**
 * On the ball: dribble towards goal, swerving away from opponents, and every
 * so often (the decision timer) choose to clear, shoot, cross or pass.
 */
export function onBall(m: Match, p: Player, dt: number): void {
  const t = p.team;
  const dir = t.attackDir;
  const gy = t.attackGoalY;
  const toGoal = t.ahead(gy, p.y); // distance to the goal line, along the attack
  const dxG = CX - p.x;
  const dGoal = Math.hypot(dxG, toGoal);

  // Dribble towards goal, swerving away from nearby opponents and the touchlines.
  let press = Infinity;
  let pressFront = false;
  let ddx = clamp(dxG / Math.max(toGoal, 80), -0.8, 0.8);
  let ddy: number = dir;
  for (const o of m.other(t).players) {
    const od = dist(o.x, o.y, p.x, p.y);
    if (od < press) {
      press = od;
      pressFront = t.ahead(o.y, p.y) > -4;
    }
    if (od < 50 && od > 0.01) {
      const w = (50 - od) / 50;
      ddx += ((p.x - o.x) / od) * w * 1.3 * t.cpu.dodge;
      ddy += ((p.y - o.y) / od) * w * 0.4 * t.cpu.dodge;
    }
  }
  if (p.x < 25) ddx += 0.7;
  if (p.x > PITCH_W - 25) ddx -= 0.7;
  [ddx, ddy] = norm(ddx, ddy);
  const s = speedOf(m, p);
  p.dvx = ddx * s;
  p.dvy = ddy * s;

  p.aiTimer -= dt;
  if (p.aiTimer > 0) return;
  p.aiTimer = m.rng.range(0.3, 0.6) * t.cpu.reaction;

  // Clear the danger near our own goal.
  if (t.depthOf(p.y) < 0.22 && press < 30) {
    lobTo(m, p, t.worldX(m.rng.range(0.15, 0.85)), t.worldY(0.55));
    return;
  }
  // Shoot when in range with a decent angle.
  if (toGoal > 10 && dGoal < 200 && Math.abs(dxG) < toGoal * 1.4 + 20) {
    const chance = dGoal < 120 ? 0.9 : dGoal < 170 ? 0.45 : 0.15;
    if (m.rng.chance(chance)) {
      aimedShot(m, p, dGoal);
      return;
    }
  }
  // Cross from the wing.
  if (toGoal < 120 && Math.abs(dxG) > BOX_HALF * 0.6 && m.rng.chance(0.5)) {
    lobTo(m, p, CX + m.rng.range(-35, 35), gy - dir * m.rng.range(30, 70));
    return;
  }
  // Pass under pressure, or now and then to a teammate further forward.
  const underPressure = press < 22 && pressFront;
  if ((underPressure && m.rng.chance(0.6)) || m.rng.chance(t.cpu.passiness * 0.25)) {
    const q = findPassTarget(m, p, { maxDist: 260, forward: 0.6 });
    if (q && (underPressure || t.ahead(q.y, p.y) > 40)) passTo(m, p, q);
  }
}

/** A CPU shot at a corner, less accurate on easier levels. */
function aimedShot(m: Match, p: Player, dGoal: number): void {
  const t = p.team;
  const err = t.cpu.shotError * 30;
  const aimX = CX + m.rng.sign() * m.rng.range(0.3, 0.85) * GOAL_HALF + m.rng.range(-err, err);
  const [fx, fy] = norm(aimX - p.x, t.attackGoalY - p.y);
  const power = clamp(0.4 + (dGoal / 200) * 0.4 + m.rng.range(-0.1, 0.15), 0.3, 1);
  shoot(m, p, fx, fy, power);
}
