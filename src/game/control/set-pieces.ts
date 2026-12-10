import { clamp, dist, norm } from '../../engine/math';
import type { Human } from '../sim/human';
import { cornerCross, passDirection, passTo, throwIn, throwTo } from '../sim/kicks';
import type { Match, Restart } from '../sim/match';
import type { Player } from '../sim/player';
import { callTeammate } from '../sim/restarts';
import { MAX_CHARGE, TAP_TIME } from '../sim/tuning';

/** How a scheme's buttons map onto taking a throw-in or corner. */
export interface SetPieceInput {
  /** Call a teammate over for a short one. */
  call: boolean;
  /** A button that takes a long one straight away, with this power (modern only). */
  instantLong: number | null;
  /** The tap-or-hold button. */
  kickPressed: boolean;
  kickHeld: boolean;
}

/**
 * A person taking a throw-in or corner: tap for a short one (to the called
 * teammate if they face them), hold for a long throw or a cross (the longer
 * the hold, the further it goes).
 */
export function takeSetPiece(m: Match, h: Human, p: Player, r: Restart, dt: number, input: SetPieceInput): void {
  if (input.call) callTeammate(m, r);
  if (input.instantLong !== null) {
    if (r.type === 'throwin') throwIn(m, p, true, h, input.instantLong);
    else cornerCross(m, p, input.instantLong, h);
    return;
  }
  if (input.kickPressed) {
    h.charging = true;
    h.charge = 0;
  }
  if (!h.charging) return;
  if (input.kickHeld && h.charge < MAX_CHARGE) {
    h.charge += dt;
    return;
  }
  h.charging = false;
  const long = h.charge >= TAP_TIME;
  const power = clamp((h.charge - TAP_TIME) / (MAX_CHARGE - TAP_TIME), 0, 1);
  const q = r.called;
  const toCalled = q && q.upright && dist(q.x, q.y, p.x, p.y) < 120 ? norm(q.x - p.x, q.y - p.y) : null;
  const facesCalled = !!toCalled && toCalled[0] * p.fx + toCalled[1] * p.fy > 0.3;
  if (r.type === 'throwin') {
    if (!long && q && facesCalled) throwTo(m, p, q, h);
    else throwIn(m, p, long, h, power);
  } else if (long) {
    cornerCross(m, p, power, h);
  } else if (q && facesCalled) {
    passTo(m, p, q, h);
  } else {
    passDirection(m, p, p.fx, p.fy, h);
  }
}

/** Is this player a set-piece taker on the spot with the ball, at a throw-in or corner? */
export function onSetPiece(m: Match, p: Player): Restart | null {
  const r = m.restart;
  return p.locked && m.ball.owner === p && r && (r.type === 'throwin' || r.type === 'corner') ? r : null;
}
