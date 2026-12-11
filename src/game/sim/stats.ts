import type { MatchEvent } from './events';
import type { Match } from './match';
import { inBox } from './referee';

/** One team's numbers. */
export interface TeamStats {
  /** Seconds with the ball in open play. */
  possession: number;
  shots: number;
  onTarget: number;
  passes: number;
  passesCompleted: number;
  tackles: number;
  corners: number;
  fouls: number;
  yellow: number;
  red: number;
}

export interface GoalRecord {
  /** The side the goal counts for (0 home, 1 away). */
  side: 0 | 1;
  scorer: string;
  /** Clock label at the time, e.g. "23'" or "45+1'". */
  minute: string;
  own: boolean;
}

const blank = (): TeamStats => ({ possession: 0, shots: 0, onTarget: 0, passes: 0, passesCompleted: 0, tackles: 0, corners: 0, fouls: 0, yellow: 0, red: 0 });

/**
 * The match statistics, built from the match's events (and the clock, for
 * possession). Shown when paused and at full time.
 */
export class MatchStats {
  readonly teams: [TeamStats, TeamStats] = [blank(), blank()];
  readonly goals: GoalRecord[] = [];
  /** The side whose pass is on its way: complete if one of theirs gets it next. */
  private passing: 0 | 1 | null = null;

  /** Possession percentage for a side, 50 when nobody has had the ball yet. */
  possessionPct(side: 0 | 1): number {
    const [a, b] = this.teams;
    const total = a.possession + b.possession;
    if (!total) return 50;
    const home = Math.round((a.possession / total) * 100);
    return side === 0 ? home : 100 - home;
  }

  /** Share of passes that reached a teammate, 0-100. */
  passAccuracy(side: 0 | 1): number {
    const t = this.teams[side];
    return t.passes ? Math.round((t.passesCompleted / t.passes) * 100) : 0;
  }

  tick(m: Match, dt: number): void {
    const o = m.ball.owner;
    if (o && m.phase === 'play') this.teams[o.team.side].possession += dt;
  }

  record(m: Match, e: MatchEvent): void {
    switch (e.type) {
      case 'pass':
      case 'through':
      case 'lob':
        this.teams[e.player.team.side].passes++;
        this.passing = e.player.team.side;
        break;
      case 'possess':
        if (this.passing !== null && e.player.team.side === this.passing) this.teams[this.passing].passesCompleted++;
        this.passing = null;
        break;
      case 'tackle':
        this.teams[e.player.team.side].tackles++;
        this.passing = null;
        break;
      case 'shot':
        this.teams[e.player.team.side].shots++;
        this.passing = null;
        break;
      case 'header':
        // A header in the box counts as a shot; elsewhere it's just a header.
        if (inBox(m.other(e.player.team), e.x, e.y)) this.teams[e.player.team.side].shots++;
        break;
      case 'save':
        // Gathering a loose ball isn't a save from a shot.
        if (e.speed > 120) this.teams[m.other(e.player.team).side].onTarget++;
        this.passing = null;
        break;
      case 'goal': {
        const own = !!e.player && e.player.team !== e.team;
        if (!own) this.teams[e.team.side].onTarget++;
        this.goals.push({ side: e.team.side, scorer: e.player?.name ?? '', minute: m.clockLabel(), own });
        this.passing = null;
        break;
      }
      case 'foul': {
        const t = this.teams[e.player.team.side];
        t.fouls++;
        if (e.card === 'red') t.red++;
        else if (e.card === 'yellow') t.yellow++;
        this.passing = null;
        break;
      }
      case 'restart':
        if (e.restart === 'corner') this.teams[e.team.side].corners++;
        this.passing = null;
        break;
      default:
        break;
    }
    // A goal walked in without a shot still counts as one.
    for (const t of this.teams) t.shots = Math.max(t.shots, t.onTarget);
  }
}
