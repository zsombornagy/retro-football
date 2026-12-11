import { clamp } from '../../engine/math';
import { BASE_SPEED, MARGIN, PITCH_H, PITCH_W } from '../config';
import { aiControl } from '../ai';
import { controlHuman } from '../control/human-control';
import type { Match } from './match';
import type { Player } from './player';
import { keepClearOfPenalty, keepOpponentsBack, walkTakerToSpot } from './restarts';
import { updateLunge, updateSlide } from './touches';
import { SPRINT, STAMINA_REGAIN } from './tuning';

/**
 * Player movement. Each step, whoever controls a player (a person or the AI)
 * sets a desired velocity (dvx, dvy); the player accelerates towards it, so
 * turns and stops have a little weight. Then players are pushed apart so they
 * don't overlap, and the ball is glued to its owner's feet.
 */

/** Seconds to get most of the way to the desired velocity. */
const ACCEL = 10;
/** Players closer than this push each other apart. */
const BODY = 6;

export function speedOf(m: Match, p: Player): number {
  let s = BASE_SPEED * p.team.pace * (p.human ? 1 : p.team.cpu.speed);
  if (p.human?.sprinting) s *= SPRINT;
  if (m.ball.owner === p) s *= 0.9;
  if (p.isGK) s *= 0.95;
  return s;
}

/** Steers a player towards a point at a fraction of full speed, slowing down to arrive. */
export function runTo(m: Match, p: Player, tx: number, ty: number, frac = 1): void {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 2.5) {
    p.dvx = p.dvy = 0;
    return;
  }
  const s = Math.min(speedOf(m, p) * frac, d * 5);
  p.dvx = (dx / d) * s;
  p.dvy = (dy / d) * s;
}

export function updatePlayers(m: Match, dt: number): void {
  const r = m.restart;
  const k = Math.min(1, ACCEL * dt);
  for (const p of m.players) {
    p.kickCooldown -= dt;
    p.stealCooldown -= dt;
    p.runT -= dt;
    p.pressT -= dt;
    if (!p.human?.sprinting) p.stamina = Math.min(1, p.stamina + STAMINA_REGAIN * dt);
    if (p.state === 'slide') {
      updateSlide(m, p, dt);
    } else if (p.state === 'lunge') {
      updateLunge(m, p, dt);
    } else if (p.state === 'dive' || p.state === 'down') {
      p.stateT -= dt;
      const f = Math.exp(-4 * dt);
      p.vx *= f;
      p.vy *= f;
      if (p.stateT <= 0) {
        if (p.state === 'dive') {
          p.state = 'down';
          p.stateT = 0.35;
        } else {
          p.state = 'run';
        }
      }
    } else {
      p.dvx = p.dvy = 0;
      if (r && r.taker === p && !r.ready) walkTakerToSpot(m, p, r);
      else if (m.phase === 'restart' && r?.type === 'kickoff' && p !== r.taker) {
        // Everyone waits for the kick-off.
      } else if (p.human && !p.isGK) controlHuman(m, p.human, dt);
      else if (!p.locked) aiControl(m, p, dt);
      p.vx += (p.dvx - p.vx) * k;
      p.vy += (p.dvy - p.vy) * k;
      if (p.locked) p.vx = p.vy = 0;
    }
    p.x = clamp(p.x + p.vx * dt, -MARGIN + 8, PITCH_W + MARGIN - 8);
    p.y = clamp(p.y + p.vy * dt, -MARGIN + 16, PITCH_H + MARGIN - 8);
    if (p.isGK) p.y = clamp(p.y, 2, PITCH_H - 2);
    const sp = Math.hypot(p.vx, p.vy);
    // CPU players face where they run; people face where they point the stick.
    if (!p.human && p.upright && !p.locked && sp > 15) {
      p.fx = p.vx / sp;
      p.fy = p.vy / sp;
    }
    p.anim += dt * (sp / 55);
  }
  separate(m.players);
  if (r && m.phase === 'restart' && r.type !== 'kickoff') keepOpponentsBack(m, r);
  if (r && m.phase === 'restart' && r.type === 'penalty') keepClearOfPenalty(m, r);
  attachBall(m);
}

/** Pushes overlapping players apart. Set-piece takers and keepers holding the ball stand firm. */
function separate(ps: Player[]): void {
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i];
    for (let j = i + 1; j < ps.length; j++) {
      const b = ps[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= BODY * BODY || d2 < 0.0001) continue;
      const d = Math.sqrt(d2);
      const push = (BODY - d) / 2;
      const nx = dx / d;
      const ny = dy / d;
      if (!a.locked && !a.holding) {
        a.x -= nx * push;
        a.y -= ny * push;
      }
      if (!b.locked && !b.holding) {
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

/** The ball sits just in front of its owner's feet, or in a keeper's hands. */
function attachBall(m: Match): void {
  const b = m.ball;
  const o = b.owner;
  if (!o) return;
  if (o.holding) {
    b.x = o.x + o.fx * 2;
    b.y = o.y + 1;
    b.z = 7;
  } else {
    b.x = o.x + o.fx * 5;
    b.y = o.y + o.fy * 4;
    b.z = 0;
  }
  b.vx = o.vx;
  b.vy = o.vy;
  b.vz = 0;
}
