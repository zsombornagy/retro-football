import { dist } from '../../engine/math';
import { CX, PITCH_H } from '../config';
import type { MatchEvent } from '../sim/events';
import type { Match } from '../sim/match';
import { sfx } from './sfx';

/**
 * The sound of a match: turns match events into sound effects, and sets the
 * crowd murmur, louder when the ball is near a goal.
 */
export class MatchSounds {
  private readonly unsubscribe: () => void;

  constructor(private readonly m: Match) {
    this.unsubscribe = m.on((e) => this.play(e));
    sfx.crowd(0.06);
  }

  detach(): void {
    this.unsubscribe();
  }

  /** Called once per step. */
  update(): void {
    const m = this.m;
    if (m.phase === 'goal') return; // the goal roar is fading by itself
    const b = m.ball;
    const near = Math.min(dist(b.x, b.y, CX, 0), dist(b.x, b.y, CX, PITCH_H));
    sfx.crowd(0.05 + (near < 160 ? 0.07 : 0));
  }

  private play(e: MatchEvent): void {
    switch (e.type) {
      case 'kick':
        sfx.kick(e.speed);
        break;
      case 'bounce':
        sfx.bounce(e.speed);
        break;
      case 'deflect':
        sfx.kick(120);
        break;
      case 'post':
        sfx.post();
        break;
      case 'challenge':
        sfx.swish();
        break;
      case 'tackle':
        sfx.tackle();
        break;
      case 'save':
        if (e.caught) sfx.catchBall();
        else sfx.kick(200);
        break;
      case 'call':
        sfx.blip();
        break;
      case 'goal':
        sfx.goal();
        break;
      case 'kickoff':
      case 'restart':
      case 'retake':
        sfx.whistle();
        break;
      case 'halftime':
        sfx.whistle(2, true);
        break;
      case 'fulltime':
        sfx.whistle(3, true);
        break;
      default:
        break;
    }
  }
}
