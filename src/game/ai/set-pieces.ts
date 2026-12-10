import { nearest } from '../../engine/math';
import { cornerCross, kick, passTo, throwIn } from '../sim/kicks';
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
  }
}
