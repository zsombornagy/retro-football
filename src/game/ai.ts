import { BOX_HALF, CROSSBAR, CX, GOAL_HALF, PITCH_W } from '../core/constants';
import { clamp, dist, norm, rand } from '../core/math';
import type { Player } from './entities';
import type { Match, Restart } from './match';

/**
 * Computer control for one player. Sets the player's desired velocity and
 * may kick the ball. Simple rules, tuned to be fun rather than realistic.
 */
export function aiControl(m: Match, p: Player, dt: number): void {
  if (p.isGK) {
    keeper(m, p, dt);
    return;
  }
  const b = m.ball;
  if (m.phase === 'goal' || m.phase === 'interval') {
    m.runTo(p, p.team.wx(p.homeX), p.team.wy(p.homeN * 0.8), 0.5);
    return;
  }
  if (b.owner === p) {
    onBall(m, p, dt);
    return;
  }
  if (m.phase === 'restart') {
    restartPosition(m, p);
    return;
  }
  if (m.chaserOf(p.team) === p || (p.pressT > 0 && b.owner && b.owner.team !== p.team)) {
    chase(m, p, dt);
    return;
  }
  if (p.runT > 0 && b.owner?.team === p.team) {
    // Asked to make a run: sprint in behind, towards goal.
    const t = p.team;
    const lane = clamp(p.x + (CX - p.x) * 0.4, 40, PITCH_W - 40);
    m.runTo(p, lane, t.attackGoalY - t.dir * 70, 1);
    return;
  }
  const [tx, ty] = formationTarget(m, p);
  const far = dist(p.x, p.y, tx, ty) > 60;
  m.runTo(p, tx, ty, far ? 1 : 0.8);
  faceBallWhenIdle(m, p);
}

function faceBallWhenIdle(m: Match, p: Player): void {
  if (Math.hypot(p.dvx, p.dvy) < 1) [p.fx, p.fy] = norm(m.ball.x - p.x, m.ball.y - p.y);
}

/** Where a player should stand: their formation slot, shifted with the ball. */
function formationTarget(m: Match, p: Player): [number, number] {
  const t = p.team;
  const b = m.ball;
  const ballN = t.ny(b.y);
  const ballLat = t.dir > 0 ? b.x / PITCH_W : 1 - b.x / PITCH_W;
  const attacking = b.owner?.team === t;
  const defending = !!b.owner && !attacking;
  let n = p.homeN * 0.55 + ballN * 0.45 + (attacking ? 0.1 : defending ? -0.06 : 0);
  if (p.role === 'FWD' && attacking) n += 0.06;
  if (p.role === 'DEF') n = Math.min(n, Math.max(ballN - 0.05, 0.1));
  n = clamp(n, 0.05, 0.9);
  const lat = clamp(p.homeX * 0.7 + ballLat * 0.3, 0.05, 0.95);
  return [t.wx(lat), t.wy(n)];
}

function chase(m: Match, p: Player, dt: number): void {
  const b = m.ball;
  const d = dist(p.x, p.y, b.x, b.y);
  if (!b.owner && (b.lofted || b.z > 4)) {
    // Wait where the ball comes down.
    const [lx, ly] = b.landing();
    m.runTo(p, lx, ly, 1);
  } else {
    const t = Math.min(d / m.speedOf(p), 1) * 0.8;
    m.runTo(p, b.x + b.vx * t, b.y + b.vy * t, 1);
  }
  const o = b.owner;
  if (o && o.team !== p.team && !o.holding && d < 16 && d > 5 && Math.random() < p.team.tuning.slideRate * dt) {
    [p.fx, p.fy] = norm(b.x - p.x, b.y - p.y);
    m.startSlide(p);
  }
}

function onBall(m: Match, p: Player, dt: number): void {
  const t = p.team;
  const dir = t.dir;
  const gy = t.attackGoalY;
  const toGoal = (gy - p.y) * dir; // distance to goal line, along attack direction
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
      pressFront = (o.y - p.y) * dir > -4;
    }
    if (od < 50 && od > 0.01) {
      const w = (50 - od) / 50;
      ddx += ((p.x - o.x) / od) * w * 1.3 * t.tuning.dodge;
      ddy += ((p.y - o.y) / od) * w * 0.4 * t.tuning.dodge;
    }
  }
  if (p.x < 25) ddx += 0.7;
  if (p.x > PITCH_W - 25) ddx -= 0.7;
  [ddx, ddy] = norm(ddx, ddy);
  const s = m.speedOf(p);
  p.dvx = ddx * s;
  p.dvy = ddy * s;

  p.aiTimer -= dt;
  if (p.aiTimer > 0) return;
  p.aiTimer = rand(0.3, 0.6) * t.tuning.reaction;

  // Clear the danger near our own goal.
  if (t.ny(p.y) < 0.22 && press < 30) {
    m.lobTo(p, t.wx(rand(0.15, 0.85)), t.wy(0.55));
    return;
  }
  // Shoot when in range with a decent angle.
  if (toGoal > 10 && dGoal < 200 && Math.abs(dxG) < toGoal * 1.4 + 20) {
    const chance = dGoal < 120 ? 0.9 : dGoal < 170 ? 0.45 : 0.15;
    if (Math.random() < chance) {
      shoot(m, p, dGoal);
      return;
    }
  }
  // Cross from the wing.
  if (toGoal < 120 && Math.abs(dxG) > BOX_HALF * 0.6 && Math.random() < 0.5) {
    m.lobTo(p, CX + rand(-35, 35), gy - dir * rand(30, 70));
    return;
  }
  // Pass under pressure, or now and then to a teammate further forward.
  const underPressure = press < 22 && pressFront;
  if ((underPressure && Math.random() < 0.6) || Math.random() < t.tuning.passiness * 0.25) {
    const q = m.findPassTarget(p, { maxDist: 260, forward: 0.6 });
    if (q && (underPressure || (q.y - p.y) * dir > 40)) m.passTo(p, q);
  }
}

function shoot(m: Match, p: Player, dGoal: number): void {
  const t = p.team;
  const side = Math.random() < 0.5 ? -1 : 1;
  const err = t.tuning.shotError * 30;
  const aimX = CX + side * rand(0.3, 0.85) * GOAL_HALF + rand(-err, err);
  const [fx, fy] = norm(aimX - p.x, t.attackGoalY - p.y);
  const power = clamp(0.4 + (dGoal / 200) * 0.4 + rand(-0.1, 0.15), 0.3, 1);
  m.shoot(p, fx, fy, power);
}

function restartPosition(m: Match, p: Player): void {
  const r = m.restart;
  if (!r || r.type === 'kickoff') return;
  if (r.called === p) {
    // Called over by the taker: come short and face the ball.
    const [sx, sy] = m.shortSpot(r);
    m.runTo(p, sx, sy, 1);
    faceBallWhenIdle(m, p);
    return;
  }
  if (r.type === 'corner') {
    const att = r.team;
    const gy = att.attackGoalY;
    const slot = p.index - 5; // midfielders 6,7 and forwards 9,10 attack the box
    if (p.team === att && (p.role === 'FWD' || p.index === 6 || p.index === 7)) {
      m.runTo(p, CX + (slot - 2.5) * 18, gy - att.dir * (30 + (slot % 3) * 18), 1);
      return;
    }
    if (p.team !== att && (p.role === 'DEF' || p.index === 6 || p.index === 7)) {
      const k = p.index % 6;
      m.runTo(p, CX + (k - 2.5) * 18, gy - att.dir * (16 + (k % 2) * 16), 1);
      return;
    }
  }
  const [tx, ty] = formationTarget(m, p);
  m.runTo(p, tx, ty, 0.9);
  faceBallWhenIdle(m, p);
}

function keeper(m: Match, p: Player, dt: number): void {
  const t = p.team;
  const b = m.ball;
  const gy = t.goalY;
  const dir = t.dir;

  if (b.owner === p) {
    p.dvx = p.dvy = 0;
    [p.fx, p.fy] = [0, dir];
    p.aiTimer -= dt;
    if (p.aiTimer <= 0) distribute(m, p);
    return;
  }
  if (m.phase === 'goal' || m.phase === 'interval') {
    m.runTo(p, CX, gy + dir * 8, 0.5);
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
        if (tt < 0.32 && Math.abs(gap) > 6 && p.state === 'run' && b.z < CROSSBAR + 4) {
          const skill = t.tuning.keeper;
          p.state = 'dive';
          p.stateT = 0.45;
          // Not every dive is perfect: weaker keepers mistime more often.
          p.vx = clamp(gap / Math.max(tt, 0.12), -210, 210) * rand(0.3 + 0.5 * skill, 1.05);
          p.vy = 0;
          p.fx = Math.sign(gap);
          p.fy = 0;
          return;
        }
      }
    }
  }

  // Rush out for loose balls in the box, and close down anyone dribbling towards goal.
  if (m.phase === 'play' && (!b.owner || b.owner.team !== t) && m.inOwnBox(t, b.x, b.y)) {
    const closest = m.nearest(m.players, b.x, b.y);
    const attackerClose = !!b.owner && dist(b.x, b.y, CX, gy) < 150;
    if (attackerClose || closest === p || dist(p.x, p.y, b.x, b.y) < 40) {
      // Head for where the ball is going, not where it is.
      tx = b.x + b.vx * 0.3;
      ty = b.y + b.vy * 0.3;
    }
  }
  m.runTo(p, tx, ty, 1);
  if (Math.hypot(p.dvx, p.dvy) < 1) [p.fx, p.fy] = norm(b.x - p.x, b.y - p.y);
}

function distribute(m: Match, p: Player): void {
  const q = m.findPassTarget(p, { minDist: 40, maxDist: 300, forward: 0.6 });
  if (q && dist(p.x, p.y, q.x, q.y) < 180 && Math.random() < 0.6) m.passTo(p, q);
  else if (q) m.lobTo(p, q.x + q.vx * 0.5, q.y + q.vy * 0.5, null, q);
  else m.lobTo(p, p.team.wx(rand(0.2, 0.8)), p.team.wy(0.5));
}

/** The CPU taker of a set piece decides what to do with it. */
export function aiRestartKick(m: Match, r: Restart): void {
  const p = r.taker;
  const t = p.team;
  switch (r.type) {
    case 'kickoff': {
      const q = m.nearest(t.players.filter((x) => x !== p && !x.isGK), p.x, p.y);
      if (q) m.passTo(p, q);
      else m.kick(p, 0, t.dir * 200, 0);
      break;
    }
    case 'throwin':
      m.throwIn(p, Math.random() < 0.25);
      break;
    case 'corner':
      m.cornerCross(p, rand(0, 1));
      break;
    case 'goalkick':
      distribute(m, p);
      break;
  }
}
