import { clamp, dist, nearest, norm } from '../../engine/math';
import { BOX_DEPTH, CX, PITCH_H } from '../config';
import type { Match } from '../sim/match';
import { runTo } from '../sim/movement';
import type { Player } from '../sim/player';
import { shortSpot } from '../sim/restarts';

/** Where players stand when they don't have the ball. */

export function faceBallWhenIdle(m: Match, p: Player): void {
  if (Math.hypot(p.dvx, p.dvy) < 1) [p.fx, p.fy] = norm(m.ball.x - p.x, m.ball.y - p.y);
}

/**
 * A player's formation slot, shifted with the ball: the team slides towards
 * the ball's side and moves up and down the pitch with it, pushing on when it
 * has the ball and dropping off when it doesn't. Defenders stay goal-side.
 */
export function formationTarget(m: Match, p: Player): [number, number] {
  const t = p.team;
  const b = m.ball;
  const ballDepth = t.depthOf(b.y);
  const attacking = b.owner?.team === t;
  const defending = !!b.owner && !attacking;
  let depth = p.slot.depth * 0.55 + ballDepth * 0.45 + (attacking ? 0.1 : defending ? -0.06 : 0);
  if (p.role === 'FWD' && attacking) depth += 0.06;
  if (p.role === 'DEF') depth = Math.min(depth, Math.max(ballDepth - 0.05, 0.1));
  depth = clamp(depth, 0.05, 0.9);
  const lat = clamp(p.slot.lat * 0.7 + t.latOf(b.x) * 0.3, 0.05, 0.95);
  return [t.worldX(lat), t.worldY(depth)];
}

/** Positions while a set piece is being taken: attackers and markers in the box at corners. */
export function restartPosition(m: Match, p: Player): void {
  const r = m.restart;
  if (!r || r.type === 'kickoff') return;
  if (r.called === p) {
    // Called over by the taker: come short and face the ball.
    const [sx, sy] = shortSpot(r);
    runTo(m, p, sx, sy, 1);
    faceBallWhenIdle(m, p);
    return;
  }
  if (r.type === 'penalty') {
    // Wait on the edge of the box, ready for a rebound.
    const def = m.other(r.team);
    const edge = def.goalY === 0 ? BOX_DEPTH + 10 : PITCH_H - BOX_DEPTH - 10;
    runTo(m, p, CX + (p.slot.lat - 0.5) * 300, edge, 0.8);
    faceBallWhenIdle(m, p);
    return;
  }
  if (r.type === 'corner') {
    const att = r.team;
    const gy = att.attackGoalY;
    const slot = p.index - 5; // midfielders 6,7 and forwards 9,10 attack the box
    if (p.team === att && (p.role === 'FWD' || p.index === 6 || p.index === 7)) {
      runTo(m, p, CX + (slot - 2.5) * 18, gy - att.attackDir * (30 + (slot % 3) * 18), 1);
      return;
    }
    if (p.team !== att && (p.role === 'DEF' || p.index === 6 || p.index === 7)) {
      const k = p.index % 6;
      runTo(m, p, CX + (k - 2.5) * 18, gy - att.attackDir * (16 + (k % 2) * 16), 1);
      return;
    }
  }
  const [tx, ty] = formationTarget(m, p);
  runTo(m, p, tx, ty, 0.9);
  faceBallWhenIdle(m, p);
}

/**
 * Picks at most one player per team to go for the ball, so the whole team
 * doesn't swarm it. Nobody chases while their own side has it. With people on
 * a team, a computer teammate only chases when clearly closer than they are.
 */
export function assignChasers(m: Match): void {
  const b = m.ball;
  for (const t of m.teams) {
    let c: Player | null = null;
    if (m.phase === 'play' && !(b.owner && (b.owner.team === t || b.owner.holding))) {
      if (!b.owner && b.receiver && b.receiver.team === t) {
        c = b.receiver.human ? null : b.receiver;
      } else {
        const px = b.x + b.vx * 0.25;
        const py = b.y + b.vy * 0.25;
        c = nearest(t.outfield.filter((p) => !p.human && p.upright), px, py);
        if (c && t.humans.length) {
          let hd = Infinity;
          for (const h of t.humans) if (h.player) hd = Math.min(hd, dist(h.player.x, h.player.y, px, py));
          if (dist(c.x, c.y, px, py) > hd - 40) c = null;
        }
      }
    }
    m.chasers.set(t, c);
  }
}
