import { dist, nearest, norm } from '../../engine/math';
import { CX, GOAL_HALF } from '../config';
import { findPassTarget } from '../sim/passing';
import type { Player } from '../sim/player';
import { cornerCross, kick, lobTo, passTo, shoot, throwIn } from '../sim/kicks';
import type { Match, Restart } from '../sim/match';
import { distribute } from './keeper';

/** A CPU taker decides what to do with a kick-off or set piece. */
export function takeRestart(m: Match, r: Restart): void {
  const p = r.taker;
  const t = p.team;
  switch (r.type) {
    case 'kickoff': {
      const q = nearest(t.outfield.filter((x) => x !== p), p.x, p.y);
      if (q) passTo(m, p, q);
      else kick(m, p, 0, t.attackDir * 200, 0);
      break;
    }
    case 'throwin':
      throwIn(m, p, m.rng.chance(0.25));
      break;
    case 'corner':
      cornerCross(m, p, m.rng.range(0, 1));
      break;
    case 'goalkick':
      distribute(m, p);
      break;
    case 'freekick':
      freeKick(m, p);
      break;
    case 'penalty':
      penalty(m, p);
      break;
  }
}

/** Near enough to goal: a shot. Otherwise a pass forward, or a long ball. */
function freeKick(m: Match, p: Player): void {
  const t = p.team;
  if (dist(p.x, p.y, CX, t.attackGoalY) < 230) {
    const [dx, dy] = norm(CX + m.rng.range(-GOAL_HALF + 6, GOAL_HALF - 6) - p.x, t.attackGoalY - p.y);
    shoot(m, p, dx, dy, m.rng.range(0.6, 0.95));
    return;
  }
  const q = findPassTarget(m, p, { minDist: 40, maxDist: 320, forward: 0.4 });
  if (q && dist(p.x, p.y, q.x, q.y) < 200) passTo(m, p, q);
  else if (q) lobTo(m, p, q.x, q.y, null, q);
  else lobTo(m, p, p.x, p.y + t.attackDir * 220);
}

/** Picks a corner and hits it. */
function penalty(m: Match, p: Player): void {
  const t = p.team;
  const side = m.rng.chance(0.5) ? 1 : -1;
  const tx = CX + side * m.rng.range(GOAL_HALF * 0.35, GOAL_HALF - 5);
  const [dx, dy] = norm(tx - p.x, t.attackGoalY - p.y);
  shoot(m, p, dx, dy, m.rng.range(0.55, 0.9));
}
