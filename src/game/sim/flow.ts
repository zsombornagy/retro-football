import { norm } from '../../engine/math';
import { CX, CY } from '../config';
import { assignHumansForKickoff } from '../control/switching';
import type { Match } from './match';
import type { Team } from './player';
import { inBox } from './referee';
import { KICKOFF_DEPTH } from './tuning';

/**
 * The match flow: kick-offs, goals, half time and full time.
 *
 *   restart --kick--> play --ball out--> restart
 *                       |--goal--> goal --3s--> restart (kick-off)
 *                       '--clock--> break --3.5s--> restart (2nd half) | over
 *
 * At 45 and 90 minutes the fourth official shows how much time is added
 * (more after goals), and the half ends when that has been played, though
 * the referee lets an attack in a penalty area finish first.
 */

const GOAL_CELEBRATION = 3;
const BREAK_LENGTH = 3.5;
/** Match minutes the referee waits at most for an attack to finish. */
const ATTACK_GRACE = 1.5;

export function updateFlow(m: Match, dt: number): void {
  if (m.phase === 'goal' || m.phase === 'break') {
    m.phaseT -= dt;
    if (m.phaseT <= 0) advance(m);
    return;
  }
  if (m.cfg.practice || (m.phase !== 'play' && m.phase !== 'restart')) return;
  const hs = m.cfg.halfSeconds;
  if (m.added === null) {
    if (m.clock >= hs) showAddedTime(m);
  } else if (m.clock >= m.halfLength && !(attackOn(m) && m.clock < m.halfLength + (hs * ATTACK_GRACE) / 45)) {
    endHalf(m);
  }
}

/** The fourth official's board: 1-3 minutes, plus one per goal this half, a little more in the second half. */
function showAddedTime(m: Match): void {
  const goals = m.teams[0].score + m.teams[1].score - m.goalsAtHalfStart;
  const minutes = Math.min(6, 1 + m.rng.int(m.half === 1 ? 2 : 3) + goals);
  m.added = minutes;
  m.emit({ type: 'addedtime', minutes });
}

/** The ball is live in a penalty area: the referee won't blow just yet. */
function attackOn(m: Match): boolean {
  const b = m.ball;
  return m.phase === 'play' && m.teams.some((t) => inBox(t, b.x, b.y));
}

function advance(m: Match): void {
  if (m.phase === 'goal') {
    // The team that conceded kicks off (in practice, always the home side).
    setupKickoff(m, m.cfg.practice ? m.teams[0] : m.other(m.scorer!), 'goal');
  } else if (m.half === 1) {
    m.half = 2;
    m.clock = 0;
    m.added = null;
    m.goalsAtHalfStart = m.teams[0].score + m.teams[1].score;
    for (const t of m.teams) t.attackDir = t.attackDir > 0 ? -1 : 1;
    setupKickoff(m, m.other(m.kickoffFirst), 'second-half');
  } else {
    m.phase = 'over';
  }
}

function endHalf(m: Match): void {
  m.emit({ type: m.half === 1 ? 'halftime' : 'fulltime' });
  m.phase = 'break';
  m.phaseT = BREAK_LENGTH;
  deadBall(m);
}

export function goalScored(m: Match, t: Team): void {
  const b = m.ball;
  t.score++;
  m.scorer = t;
  m.emit({ type: 'goal', x: b.x, y: b.y, speed: b.speed, team: t, player: b.lastTouch ?? undefined });
  m.phase = 'goal';
  m.phaseT = GOAL_CELEBRATION;
  deadBall(m);
  b.bender = null;
}

/** Stops play: nobody has the ball and no set piece is waiting. */
function deadBall(m: Match): void {
  m.restart = null;
  m.retake = null;
  m.ball.owner = null;
  for (const p of m.players) {
    p.locked = false;
    p.holding = false;
  }
}

/** Both teams line up in their own half, and `team` waits at the centre spot. */
export function setupKickoff(m: Match, team: Team, reason: 'start' | 'second-half' | 'goal'): void {
  for (const t of m.teams) {
    for (const p of t.players) {
      // The defending forwards stand just outside the centre circle.
      const depth = t !== team && p.role === 'FWD' ? 0.41 : KICKOFF_DEPTH[p.role];
      p.x = t.worldX(p.slot.lat);
      p.y = t.worldY(depth);
      p.vx = p.vy = p.dvx = p.dvy = 0;
      p.fx = 0;
      p.fy = t.attackDir;
      p.state = 'run';
      p.locked = false;
      p.holding = false;
      p.kickCooldown = 0;
    }
  }
  // The taker stands at the centre spot, facing his strike partner for an easy first pass.
  // The two forwards (or whoever is left up front after a red card).
  const front = [...team.outfield].sort((a, b) => team.ahead(b.y, a.y));
  const fwds = team.outfield.filter((p) => p.role === 'FWD');
  const taker = fwds[0] ?? front[0];
  const partner = fwds[1] ?? front.find((p) => p !== taker)!;
  partner.y = team.worldY(0.47);
  const [fx, fy] = norm(partner.x - CX, partner.y - CY);
  taker.x = CX - fx * 5;
  taker.y = CY - fy * 4;
  taker.fx = fx;
  taker.fy = fy;
  taker.locked = true;
  m.ball.place(CX, CY);
  m.ball.owner = taker;
  for (const t of m.teams) assignHumansForKickoff(t, t === team ? taker : null);
  m.restart = { type: 'kickoff', team, x: CX, y: CY, fx, fy, taker, ready: true, t: 0, readyT: 0, aiDelay: 1.2, called: null, ballHome: true, toss: null };
  m.phase = 'restart';
  m.retake = null;
  m.emit({ type: 'kickoff', team, reason });
}
