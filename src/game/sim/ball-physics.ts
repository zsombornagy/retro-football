import { clamp, sign } from '../../engine/math';
import { CROSSBAR, CX, GOAL_DEPTH, GOAL_HALF, MARGIN, PITCH_H, PITCH_W } from '../config';
import type { Match } from './match';

/**
 * The free ball each step: aftertouch from the person who kicked it, finesse
 * curl, then flight and rolling (Ball.integrate). During a goal celebration
 * the net holds the ball.
 */

/** Sideways bend from aftertouch, px/s² at full stick. */
const BEND = 320;
/** Lift from pulling back, and dip from pushing forward, px/s² at full stick. */
const LIFT = 260;
const DIP = 200;

export function updateBall(m: Match, dt: number): void {
  const b = m.ball;
  if (b.owner || b.carried) {
    b.lofted = false;
    return;
  }
  if (b.bender && b.bendT > 0) {
    // Aftertouch: the stick, relative to the ball's direction, bends, lifts or dips it.
    b.bendT -= dt;
    const sp = b.speed;
    const d = b.bender.device;
    if (sp > 80) {
      const ux = b.vx / sp;
      const uy = b.vy / sp;
      const lateral = d.x * -uy + d.y * ux;
      const along = d.x * ux + d.y * uy;
      b.vx += -uy * lateral * BEND * dt;
      b.vy += ux * lateral * BEND * dt;
      if (along < -0.4) b.vz += LIFT * -along * dt;
      else if (along > 0.4 && b.z > 0) b.vz -= DIP * along * dt;
    }
  }
  if (b.curlT > 0) {
    // Finesse shot: bend sideways, across the direction of travel.
    b.curlT -= dt;
    const sp = b.speed || 1;
    const [vx, vy] = [b.vx, b.vy];
    b.vx += (-vy / sp) * b.curl * dt;
    b.vy += (vx / sp) * b.curl * dt;
  }
  const bounce = b.integrate(dt);
  if (b.lofted && b.z <= 0) b.lofted = false;
  if (bounce > 90) m.emit({ type: 'bounce', x: b.x, y: b.y, speed: bounce });
  if (m.phase === 'goal') keepBallInNet(m);
  b.x = clamp(b.x, -MARGIN + 4, PITCH_W + MARGIN - 4);
  b.y = clamp(b.y, -MARGIN + 4, PITCH_H + MARGIN - 4);
}

/** The net holds the ball: it can't bounce back out over the goal line. */
function keepBallInNet(m: Match): void {
  const b = m.ball;
  if (!m.scorer) return;
  const inTop = m.scorer.attackGoalY === 0;
  const back = inTop ? -GOAL_DEPTH + 1 : PITCH_H + GOAL_DEPTH - 1;
  const line = inTop ? -1 : PITCH_H + 1;
  if ((inTop && b.y < back) || (!inTop && b.y > back)) {
    b.y = back;
    b.vy *= -0.15;
  }
  if ((inTop && b.y > line) || (!inTop && b.y < line)) {
    b.y = line;
    b.vy = 0;
  }
  if (Math.abs(b.x - CX) > GOAL_HALF - 2) {
    b.x = CX + sign(b.x - CX) * (GOAL_HALF - 2);
    b.vx *= -0.3;
  }
  if (b.z > CROSSBAR - 3) {
    b.z = CROSSBAR - 3;
    b.vz = Math.min(0, b.vz);
  }
}
