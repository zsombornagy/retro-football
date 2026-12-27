import { dist } from '../../engine/math';
import type { Human } from '../sim/human';
import type { Match } from '../sim/match';
import { runTo, speedOf } from '../sim/movement';
import { canAim } from '../sim/restarts';
import { STAMINA_DRAIN } from '../sim/tuning';
import { flickSwitch, switchToBall } from './switching';

/**
 * What every control scheme shares: the stick moves and turns the player,
 * a person receiving a pass is helped to meet it, sprinting uses stamina,
 * and the change-player button or a right-stick flick moves to a teammate.
 * The scheme then handles the other buttons.
 */

/** Per-person timers and sprinting, once per step before anyone moves. */
export function updateHumans(m: Match, dt: number): void {
  for (const h of m.humans) {
    const d = h.device;
    // Both schemes interpret a charge that's no longer held as a kick.
    if (h.disconnects !== d.disconnects) {
      h.disconnects = d.disconnects;
      h.cancelKick();
      h.queued = null;
      h.charge = h.queuedT = h.kickBuffer = 0;
      h.flickReady = true;
    }
    h.switchCooldown -= dt;
    h.tackleCooldown -= dt;
    h.kickBuffer = m.scheme.kickPressed(d) ? 0.25 : h.kickBuffer - dt;
    h.queuedT -= dt;
    if (h.queuedT <= 0) h.queued = null;
    const p = h.player;
    const moving = Math.hypot(d.x, d.y) > 0.25;
    h.sprinting = !!p && m.scheme.sprint(d) && moving && p.stamina > 0.02 && m.phase === 'play';
    if (p && h.sprinting) p.stamina = Math.max(0, p.stamina - STAMINA_DRAIN * dt);
    // Changing player works whatever the current one is doing: even mid-slide or on the floor.
    if (p && m.scheme.switchPressed(d)) switchToBall(m, h);
    flickSwitch(m, h);
  }
}

/** Steers a person's player for one step. */
export function controlHuman(m: Match, h: Human, dt: number): void {
  const p = h.player;
  if (!p) return;
  const d = h.device;
  const b = m.ball;
  let ix = d.x;
  let iy = d.y;
  let mag = Math.hypot(ix, iy);
  if (mag > 1) {
    ix /= mag;
    iy /= mag;
    mag = 1;
  }
  // Turn to face the stick. Set-piece takers can only aim into the pitch.
  if (mag > 0.25) {
    const fx = ix / mag;
    const fy = iy / mag;
    if (!p.locked || canAim(m.restart, fx, fy)) {
      p.fx = fx;
      p.fy = fy;
    }
  }

  if (!p.locked) {
    if (b.receiver === p && !b.owner && m.phase === 'play') {
      // A pass is on its way: run to meet it. The stick only nudges the run, so a
      // player still holding the direction they passed in doesn't run away from the ball.
      const [tx, ty] = b.meetPoint(p.x, p.y);
      const s = speedOf(m, p);
      const dd = dist(p.x, p.y, tx, ty);
      let mx = dd > 3 ? (tx - p.x) / dd : 0;
      let my = dd > 3 ? (ty - p.y) / dd : 0;
      mx += ix * 0.35;
      my += iy * 0.35;
      const ml = Math.hypot(mx, my);
      const k = (ml > 1 ? 1 / ml : 1) * s * Math.min(1, dd / 12 + 0.35);
      p.dvx = mx * k;
      p.dvy = my * k;
    } else if (m.scheme.chase(d) && b.owner !== p && m.phase === 'play' && p.upright) {
      // Holding the chase button without the ball: run at it automatically.
      const [tx, ty] = b.owner ? [b.x + b.vx * 0.25, b.y + b.vy * 0.25] : b.meetPoint(p.x, p.y);
      runTo(m, p, tx, ty, 1);
    } else {
      const s = speedOf(m, p);
      p.dvx = ix * s;
      p.dvy = iy * s;
    }
  }

  m.scheme.act(m, h, p, dt);
}
