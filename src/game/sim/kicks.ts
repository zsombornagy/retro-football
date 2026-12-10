import { clamp, dist, nearest, norm } from '../../engine/math';
import { AIR_K, BOX_HALF, CX, GOAL_HALF, GRAVITY, PITCH_H, PITCH_W, ROLL_K } from '../config';
import { assignHuman } from '../control/switching';
import type { Human } from './human';
import type { Match } from './match';
import { assistedTarget, findPassTarget } from './passing';
import type { Player } from './player';
import { restartTaken } from './restarts';
import { AFTERTOUCH, FINESSE } from './tuning';

/**
 * Every way of striking the ball. They all end in kick(), which sets the
 * ball's velocity and bookkeeping. `h` is the person who kicked it, if any:
 * they get aftertouch, and control follows their pass to the receiver.
 *
 * Speeds are worked out from the ball physics so passes arrive: a rolling
 * ball loses speed exponentially (ROLL_K), so covering distance d needs a
 * starting speed of about ROLL_K * d, plus a margin to still be moving.
 */

export function kick(m: Match, p: Player, vx: number, vy: number, vz: number, h: Human | null = null, receiver: Player | null = null): void {
  const b = m.ball;
  b.owner = null;
  p.holding = false;
  p.locked = false;
  b.vx = vx;
  b.vy = vy;
  b.vz = vz;
  if (vz > 0) b.z = Math.max(b.z, 1);
  b.lastTouch = p;
  b.receiver = receiver;
  b.kickedBy = h;
  b.bender = h;
  b.bendT = h ? AFTERTOUCH : 0;
  b.lofted = false;
  b.curl = 0;
  b.curlT = 0;
  // The press that made this kick must not also count as a first-time kick on arrival.
  if (h) h.kickBuffer = 0;
  p.kickCooldown = 0.3;
  m.emit({ type: 'kick', x: b.x, y: b.y, speed: Math.hypot(vx, vy), player: p });
  if (m.phase === 'restart' && m.restart) restartTaken(m, p);
  // Pass-and-follow: control jumps to the player receiving the pass.
  if (h && receiver && !receiver.isGK && receiver.team === h.team && !receiver.human) assignHuman(h, receiver);
}

/** A pass along the ground to a teammate's feet, aimed where they are running to. */
export function passTo(m: Match, p: Player, q: Player, h: Human | null = null, extra = 0): void {
  const d0 = dist(p.x, p.y, q.x, q.y);
  const lead = (d0 / 260) * 0.7;
  const tx = q.x + q.vx * lead;
  const ty = q.y + q.vy * lead;
  const d = dist(p.x, p.y, tx, ty);
  if (d > 250) {
    lobTo(m, p, tx, ty, h, q);
    return;
  }
  // Fast enough to still be rolling firmly when it reaches the receiver.
  const v = clamp(ROLL_K * d + 115 + extra, 160, 450);
  const [nx, ny] = norm(tx - p.x, ty - p.y);
  kick(m, p, nx * v, ny * v, 0, h, q);
  m.emit({ type: 'pass', x: p.x, y: p.y, speed: v, player: p, other: q });
}

/** A pass to the best teammate roughly in this direction, or just a firm ball that way. */
export function passDirection(m: Match, p: Player, fx: number, fy: number, h: Human | null = null): void {
  const q = findPassTarget(m, p, { dirX: fx, dirY: fy, cone: 0.6, maxDist: 330, forward: 0 });
  if (q) passTo(m, p, q, h);
  else kick(m, p, fx * 270, fy * 270, 0, h);
}

/** A person's pass: to the teammate nearest the stick direction. Holding adds pace. */
export function assistedPass(m: Match, p: Player, dx: number, dy: number, power: number, h: Human | null = null): void {
  const q = assistedTarget(m, p, dx, dy);
  if (q) passTo(m, p, q, h, power * 120);
  else kick(m, p, dx * (200 + power * 200), dy * (200 + power * 200), 0, h);
}

/** A pass into space ahead of a teammate, who runs on to it. */
export function throughBall(m: Match, p: Player, dx: number, dy: number, power: number, h: Human | null = null): void {
  const t = p.team;
  const q = findPassTarget(m, p, { dirX: dx, dirY: dy, cone: 0.25, maxDist: 380, forward: 0.8, assist: true });
  if (!q) {
    assistedPass(m, p, dx, dy, power, h);
    return;
  }
  const lead = 55 + power * 60;
  // Into the space between the receiver and goal, nudged the way the stick points.
  const [gx, gy] = norm(CX - q.x, t.attackGoalY - q.y);
  const tx = clamp(q.x + (gx * 0.6 + dx * 0.4) * lead, 10, PITCH_W - 10);
  const ty = clamp(q.y + (gy * 0.6 + dy * 0.4) * lead, 10, PITCH_H - 10);
  const d = dist(p.x, p.y, tx, ty);
  const v = clamp(ROLL_K * d + 55, 150, 420);
  const [nx, ny] = norm(tx - p.x, ty - p.y);
  q.runT = 1.6;
  kick(m, p, nx * v, ny * v, 0, h, q);
  m.emit({ type: 'through', x: p.x, y: p.y, speed: v, player: p, other: q });
}

/** A shot: harder with more power, and it rises with it too. */
export function shoot(m: Match, p: Player, fx: number, fy: number, power: number, h: Human | null = null): void {
  const v = 300 + 200 * power;
  const vz = 20 + 100 * power + m.rng.range(0, 15);
  kick(m, p, fx * v, fy * v, vz, h);
  m.emit({ type: 'shot', x: p.x, y: p.y, speed: v, player: p });
}

/** A placed, curling shot at the far corner: slower but accurate. */
export function finesseShot(m: Match, p: Player, dx: number, dy: number, h: Human | null = null): void {
  const t = p.team;
  const gy = t.attackGoalY;
  if ((gy - p.y) * t.attackDir <= 0 || dy * t.attackDir <= 0) {
    shoot(m, p, dx, dy, 0.5, h);
    return;
  }
  // Far post from where the stick points, so it can be steered to either corner.
  const xAim = p.x + (dx / dy) * (gy - p.y);
  const side = xAim >= CX ? 1 : -1;
  const postX = CX + side * (GOAL_HALF - 5);
  const v = (300 + 200 * 0.6) * FINESSE;
  const d = dist(p.x, p.y, postX, gy);
  const T = d / v;
  const bend = 18;
  // Start aimed wide of the post and curl it back in: a constant sideways
  // acceleration a over time T moves it a*T²/2, so a = 2*bend/T².
  const [nx, ny] = norm(postX + side * bend - p.x, gy - p.y);
  kick(m, p, nx * v, ny * v, 35 + m.rng.range(0, 10), h);
  const b = m.ball;
  // Sideways pull back towards the goal: the sign depends on which way the ball travels.
  b.curl = (side * Math.sign(ny) * 2 * bend) / (T * T);
  b.curlT = T;
  m.emit({ type: 'shot', x: p.x, y: p.y, speed: v, player: p });
}

/**
 * A chipped ball that lands at (tx, ty). It is "lofted" until it first lands:
 * only the intended teammate (and a keeper in his box) can reach it, so
 * opponents can't just pluck it out of the air. Without a named target, the
 * teammate nearest the landing spot becomes the receiver.
 */
export function lobTo(m: Match, p: Player, tx: number, ty: number, h: Human | null = null, q: Player | null = null): void {
  const d = Math.max(20, dist(p.x, p.y, tx, ty));
  const vz = clamp(100 + d * 0.4, 140, 270);
  // Flight time from the launch speed, then the ground speed that covers d against air drag.
  const T = (2 * vz) / GRAVITY;
  const v = ((d * AIR_K) / (1 - Math.exp(-AIR_K * T))) * 0.9;
  const [nx, ny] = norm(tx - p.x, ty - p.y);
  if (!q) {
    const lx = p.x + nx * d * 0.9;
    const ly = p.y + ny * d * 0.9;
    const near = nearest(p.team.outfield.filter((o) => o !== p && o.upright), lx, ly);
    if (near && dist(near.x, near.y, lx, ly) < 90) q = near;
  }
  kick(m, p, nx * v, ny * v, vz, h, q);
  m.ball.lofted = true;
  m.emit({ type: 'lob', x: p.x, y: p.y, speed: v, player: p, other: q ?? undefined });
}

/** A person's high ball: a cross into the box from the wing, otherwise a chip to a teammate ahead. */
export function lobOrCross(m: Match, p: Player, h: Human): void {
  const t = p.team;
  const inFinalThird = t.depthOf(p.y) > 0.7;
  const wide = Math.abs(p.x - CX) > BOX_HALF * 0.5;
  const boxX = CX + m.rng.range(-30, 30);
  const boxY = t.attackGoalY - t.attackDir * m.rng.range(35, 70);
  const [bx, by] = norm(boxX - p.x, boxY - p.y);
  if (inFinalThird && wide && p.fx * bx + p.fy * by > 0.2) {
    lobTo(m, p, boxX, boxY, h);
    return;
  }
  const q = findPassTarget(m, p, { dirX: p.fx, dirY: p.fy, cone: 0.7, minDist: 70, maxDist: 340, forward: 0 });
  if (q) lobTo(m, p, q.x + q.vx * 0.6, q.y + q.vy * 0.6, h, q);
  else lobTo(m, p, p.x + p.fx * 170, p.y + p.fy * 170, h);
}

/** A short throw at a teammate's feet. */
export function throwTo(m: Match, p: Player, q: Player, h: Human | null = null): void {
  m.ball.z = 8;
  const d = dist(p.x, p.y, q.x, q.y);
  const v = clamp(ROLL_K * d + 70, 110, 300);
  const [nx, ny] = norm(q.x - p.x, q.y - p.y);
  kick(m, p, nx * v, ny * v, 30, h, q);
}

/** A throw-in the way the taker faces: short to a teammate there, or long (further with more power). */
export function throwIn(m: Match, p: Player, long: boolean, h: Human | null = null, power = 0.5): void {
  m.ball.z = 8;
  if (long) {
    const d = 100 + power * 90;
    lobTo(m, p, p.x + p.fx * d, p.y + p.fy * d, h);
    return;
  }
  const q = findPassTarget(m, p, { dirX: p.fx, dirY: p.fy, cone: 0.4, maxDist: 180, forward: 0 });
  if (q) throwTo(m, p, q, h);
  else kick(m, p, p.fx * 180, p.fy * 180, 30, h);
}

/** A corner swung into the box: a soft one drops at the near post, a hard one at the far post. */
export function cornerCross(m: Match, p: Player, power: number, h: Human | null = null): void {
  const t = p.team;
  const near = p.x < CX ? -1 : 1;
  const x = CX + near * (30 - power * 60) + m.rng.range(-8, 8);
  const y = t.attackGoalY - t.attackDir * m.rng.range(28, 52);
  lobTo(m, p, x, y, h);
}
