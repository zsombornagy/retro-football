import { clamp } from '../../engine/math';
import { CX, PITCH_W } from '../config';
import type { Match } from '../sim/match';
import { runTo } from '../sim/movement';
import type { Player } from '../sim/player';
import { keeper } from './keeper';
import { chase, onBall } from './outfield';
import { faceBallWhenIdle, formationTarget, restartPosition } from './positioning';

/**
 * Computer control for one player, once per step. It sets the player's
 * desired velocity and may kick the ball. Each outfield player is in one of
 * a few modes, checked in order:
 *
 *   on the ball      -> dribble, pass, shoot or cross       (outfield.ts)
 *   set piece        -> take up a set-piece position         (positioning.ts)
 *   team's chaser    -> go for the ball                      (outfield.ts)
 *   asked to run     -> sprint in behind the defence
 *   otherwise        -> hold a formation slot that shifts with play
 *
 * Simple rules, tuned to be fun rather than realistic. Difficulty only
 * changes the numbers in the team's CpuProfile.
 */
export function aiControl(m: Match, p: Player, dt: number): void {
  if (p.isGK) {
    keeper(m, p, dt);
    return;
  }
  const b = m.ball;
  if (m.phase === 'goal' || m.phase === 'break') {
    runTo(m, p, p.team.worldX(p.slot.lat), p.team.worldY(p.slot.depth * 0.8), 0.5);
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
    runTo(m, p, lane, t.attackGoalY - t.attackDir * 70, 1);
    return;
  }
  const [tx, ty] = formationTarget(m, p);
  const far = Math.hypot(p.x - tx, p.y - ty) > 60;
  runTo(m, p, tx, ty, far ? 1 : 0.8);
  faceBallWhenIdle(m, p);
}
