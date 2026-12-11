import { clamp, dist, nearest, norm } from '../../engine/math';
import { CX, PITCH_H, PITCH_W, SIX_DEPTH, SIX_HALF } from '../config';
import { takeRestart } from '../ai/set-pieces';
import { assignHuman, nearestHuman } from '../control/switching';
import type { RestartType } from './events';
import type { Line, Match, Restart } from './match';
import { speedOf } from './movement';
import type { Player, Team } from './player';
import { RETAKE_WINDOW, SET_PIECE_DISTANCE, THROW_IN_MIN_INWARD } from './tuning';

/**
 * Set pieces: throw-ins, corners and goal kicks (kick-offs are set up in flow.ts).
 *
 * The taker walks to the ball, then stands "locked" on the spot, able to aim
 * but not move, until the kick. Opponents are kept back. A throw-in or corner
 * that goes straight back out over the same line, untouched, is retaken.
 */

export function startRestart(m: Match, type: RestartType, team: Team, x: number, y: number, retake = false): void {
  if (!team.outfield.length && type !== 'goalkick') {
    // Practice: the keeper-only side can't take throw-ins or corners, so the
    // other side gets the ball back (a corner at their own end becomes a goal kick).
    team = m.other(team);
    if (type === 'corner') {
      type = 'goalkick';
      x = CX + (x < CX ? -1 : 1) * SIX_HALF * 0.5;
      y = y < PITCH_H / 2 ? SIX_DEPTH : PITCH_H - SIX_DEPTH;
    }
  }
  m.retake = null;
  m.ball.place(x, y);
  for (const p of m.players) {
    p.locked = false;
    p.holding = false;
  }
  // The direction the taker faces: into the pitch.
  let fx = 0;
  let fy = 0;
  if (type === 'throwin') fx = x <= 0 ? 1 : -1;
  else if (type === 'corner') [fx, fy] = norm(CX - x, team.attackGoalY - team.attackDir * 70 - y);
  else fy = team.attackDir;

  let taker: Player;
  if (type === 'goalkick') {
    taker = team.keeper;
  } else {
    taker = nearest(team.outfield, x, y)!;
    if (team.humans.length) assignHuman(nearestHuman(team, x, y) ?? team.humans[0], taker);
  }
  const aiDelay = m.rng.range(0.6, 1.2) * team.cpu.reaction;
  m.restart = { type, team, x, y, fx, fy, taker, ready: false, t: 0, readyT: 0, aiDelay, called: null };
  m.phase = 'restart';
  m.emit({ type: retake ? 'retake' : 'restart', team, restart: type, x, y });
}

export function updateRestart(m: Match, dt: number): void {
  const r = m.restart;
  if (!r) return;
  r.t += dt;
  if (r.ready) {
    r.readyT += dt;
    if (!r.taker.human && r.readyT > r.aiDelay) takeRestart(m, r);
  }
}

/** The taker walks to the ball; once there (or after 3 s) he is locked on the spot with it. */
export function walkTakerToSpot(m: Match, p: Player, r: Restart): void {
  const tx = r.x - r.fx * 5;
  const ty = r.y - r.fy * 4;
  const d = dist(p.x, p.y, tx, ty);
  if (d < 2 || r.t > 3) {
    p.x = tx;
    p.y = ty;
    p.vx = p.vy = 0;
    p.fx = r.fx;
    p.fy = r.fy;
    p.locked = true;
    p.state = 'run';
    r.ready = true;
    m.ball.owner = p;
  } else {
    const s = speedOf(m, p);
    p.dvx = ((tx - p.x) / d) * s;
    p.dvy = ((ty - p.y) / d) * s;
  }
}

/** Opponents may not stand near a set piece. */
export function keepOpponentsBack(m: Match, r: Restart): void {
  for (const p of m.other(r.team).players) {
    const dx = p.x - r.x;
    const dy = p.y - r.y;
    const d = Math.hypot(dx, dy);
    if (d < SET_PIECE_DISTANCE && d > 0.01) {
      p.x = r.x + (dx / d) * SET_PIECE_DISTANCE;
      p.y = r.y + (dy / d) * SET_PIECE_DISTANCE;
    }
  }
}

/** Set-piece takers may only aim into the pitch. */
export function canAim(r: Restart | null, fx: number, fy: number): boolean {
  return !r || r.type === 'kickoff' || fx * r.fx + fy * r.fy > 0.45;
}

/** Asks the nearest computer-controlled teammate to come short for a quick pass. */
export function callTeammate(m: Match, r: Restart): void {
  if (r.type !== 'throwin' && r.type !== 'corner') return;
  const q = nearest(r.team.outfield.filter((p) => p !== r.taker && !p.human && p !== r.called), r.x, r.y);
  if (!q) return;
  r.called = q;
  m.emit({ type: 'call', x: q.x, y: q.y, player: q });
}

/** Where a called teammate stands: close to the taker, a little up the pitch. */
export function shortSpot(r: Restart): [number, number] {
  const t = r.team;
  if (r.type === 'throwin') return [r.x + r.fx * 38, clamp(r.y + t.attackDir * 26, 24, PITCH_H - 24)];
  // Corner: along the goal line towards the middle, a step infield.
  return [r.x + (r.x < CX ? 1 : -1) * 44, r.y - t.attackDir * 26];
}

/**
 * The ball has just been kicked from a restart: play is live. Called by kick()
 * after the ball's velocity is set.
 */
export function restartTaken(m: Match, p: Player): void {
  const r = m.restart!;
  const b = m.ball;
  if (r.type === 'throwin' || r.type === 'corner') {
    const line: Line = r.type === 'throwin' ? (r.x < CX ? 'left' : 'right') : r.y < PITCH_H / 2 ? 'top' : 'bottom';
    m.retake = { type: r.type, line, team: r.team, x: r.x, y: r.y, taker: p, t: RETAKE_WINDOW };
    // The taker stands off the pitch with the ball held in front of him, so an angled
    // throw or corner would start outside the line and be called out at once.
    b.x = clamp(b.x, 1, PITCH_W - 1);
    b.y = clamp(b.y, 1, PITCH_H - 1);
  }
  if (r.type === 'throwin') {
    // A throw always goes some way into the pitch, and the stick can't bend it back out.
    const sp = b.speed;
    if (sp > 0 && (b.vx / sp) * r.fx < THROW_IN_MIN_INWARD) {
      b.vx = r.fx * THROW_IN_MIN_INWARD * sp;
      b.vy = (b.vy < 0 ? -1 : 1) * Math.sqrt(1 - THROW_IN_MIN_INWARD ** 2) * sp;
    }
    b.bender = null;
    b.bendT = 0;
  }
  m.phase = 'play';
  m.restart = null;
}

/** The retake window closes after a while, or as soon as anyone else touches the ball. */
export function updateRetake(m: Match, dt: number): void {
  const rt = m.retake;
  if (!rt) return;
  rt.t -= dt;
  if (rt.t <= 0 || m.phase !== 'play' || m.ball.lastTouch !== rt.taker) m.retake = null;
}

/**
 * A throw-in or corner that went straight back out over its own line, without
 * anyone else touching it, is taken again. `line` is where the ball went out.
 */
export function tryRetake(m: Match, line: Line): boolean {
  const rt = m.retake;
  if (!rt || rt.line !== line || m.ball.lastTouch !== rt.taker) return false;
  m.ball.owner = null;
  startRestart(m, rt.type, rt.team, rt.x, rt.y, true);
  return true;
}
