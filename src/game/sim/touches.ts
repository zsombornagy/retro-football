import { clamp, dist, norm } from '../../engine/math';
import { CROSSBAR, CX, GOAL_HALF } from '../config';
import type { Human } from './human';
import { kick } from './kicks';
import type { Match } from './match';
import { aimAssist } from './passing';
import type { Player } from './player';
import { inBox } from './referee';
import { commitFoul } from './fouls';
import { BEHIND_CLEAN, CONTROL_SPEED, FOUL_BALL_RANGE, LUNGE_RECOVER, LUNGE_SPEED, LUNGE_TIME, LUNGE_WIN, REACH_CPU, REACH_HUMAN, REACH_RECEIVER, TRAP_SPEED } from './tuning';

/**
 * Touches: who gets to a loose ball and what happens when they do (control,
 * header, keeper save), and taking the ball off whoever has it (steals,
 * slide tackles, standing tackles, keepers smothering it).
 */

/** Each step in open play: the closest player within reach of a loose ball touches it. */
export function checkPossession(m: Match): void {
  const b = m.ball;
  if (b.owner) return;
  let best: Player | null = null;
  let bestD = Infinity;
  let kind: 'keeper' | 'control' | 'header' = 'control';
  for (const p of m.players) {
    if (p.kickCooldown > 0) continue;
    const d = dist(p.x, p.y, b.x, b.y);
    if (p.isGK && inBox(p.team, b.x, b.y) && (p.state === 'run' || p.state === 'dive')) {
      const reach = p.state === 'dive' ? 10 : 7;
      if (d < reach && b.z < CROSSBAR + 4 && d < bestD) {
        best = p;
        bestD = d;
        kind = 'keeper';
      }
    } else if (p.upright) {
      const receiver = b.receiver === p;
      // A chipped ball can only be met by the player it was meant for, until it lands.
      if (b.lofted && !receiver) continue;
      let reach = receiver ? REACH_RECEIVER : p.human ? REACH_HUMAN : REACH_CPU;
      // A firm pass flying past is hard to cut out: only if it comes straight at you.
      if (!receiver && b.receiver && b.speed > TRAP_SPEED) reach = 4.5;
      if (d >= reach || d >= bestD) continue;
      const low = receiver ? 7 : 5;
      if (b.z < low) {
        best = p;
        bestD = d;
        kind = 'control';
      } else if (b.z < 17) {
        best = p;
        bestD = d;
        kind = 'header';
      }
    }
  }
  if (!best) return;
  if (kind === 'keeper') keeperTouch(m, best);
  else if (kind === 'header') header(m, best);
  else control(m, best);
}

/** Bringing a ground ball under control, unless it is too hot to handle. */
function control(m: Match, p: Player): void {
  const b = m.ball;
  if (b.speed > CONTROL_SPEED) {
    // It ricochets off the player.
    b.vx = -b.vx * 0.25 + m.rng.range(-60, 60);
    b.vy = -b.vy * 0.25 + m.rng.range(-60, 60);
    b.touch(p);
    p.kickCooldown = 0.25;
    m.emit({ type: 'deflect', x: b.x, y: b.y, player: p });
    return;
  }
  const prev = b.lastTouch;
  b.take(p);
  p.aiTimer = m.rng.range(0.15, 0.35) * p.team.cpu.reaction;
  if (prev !== p) m.emit({ type: 'possess', x: p.x, y: p.y, player: p, other: prev ?? undefined });
  // A button pressed just before the ball arrived is a first-time kick.
  if (p.human) m.scheme.onReceive(m, p.human, p);
}

function header(m: Match, p: Player): void {
  const h = p.human;
  const t = p.team;
  let fx: number;
  let fy: number;
  let v = 250;
  if (h) {
    if (dist(p.x, p.y, CX, t.attackGoalY) < 140 && t.ahead(t.attackGoalY, p.y) > 0) {
      // Near goal, a header from a cross goes towards the goal by itself.
      [fx, fy] = norm(CX + m.rng.range(-0.8, 0.8) * GOAL_HALF - p.x, t.attackGoalY - p.y);
      v = 300;
    } else {
      [fx, fy] = aimAssist(p, p.fx, p.fy);
    }
    if (h.kickBuffer > 0) v = 330;
  } else if (t.depthOf(p.y) > 0.7) {
    const err = t.cpu.shotError * 40;
    [fx, fy] = norm(CX + m.rng.range(-GOAL_HALF, GOAL_HALF) * 0.7 + m.rng.range(-err, err) - p.x, t.attackGoalY - p.y);
  } else {
    [fx, fy] = norm(m.rng.range(-0.5, 0.5), t.attackDir);
  }
  kick(m, p, fx * v, fy * v, 50, h);
  m.emit({ type: 'header', x: p.x, y: p.y, speed: v, player: p });
}

/** A keeper gets to the ball: catches it, or parries it if it's too hot. */
function keeperTouch(m: Match, p: Player): void {
  const b = m.ball;
  const sp = b.speed;
  const skill = p.team.cpu.keeper + p.team.data.rating * 0.01;
  const chance = sp < 180 ? 0.97 : clamp(skill - (sp - 180) / 450, 0.2, 0.95);
  const caught = m.rng.chance(chance);
  if (caught) {
    b.take(p);
    p.holding = true;
    p.aiTimer = m.rng.range(0.8, 1.3);
  } else {
    b.vx = -b.vx * 0.35 + m.rng.range(-90, 90);
    b.vy = -b.vy * 0.35 + m.rng.range(-40, 40);
    b.vz = 60;
    b.touch(p);
    p.kickCooldown = 0.4;
  }
  m.emit({ type: 'save', x: b.x, y: b.y, speed: sp, player: p, caught });
}

/**
 * Opponents close to the ball carrier may take it, just by getting a foot in.
 * The odds depend on who is challenging, and a keeper in his box dives on it.
 */
export function checkSteals(m: Match): void {
  const b = m.ball;
  const o = b.owner;
  if (!o || o.holding) return;
  for (const q of m.other(o.team).players) {
    if (!q.upright || q.stealCooldown > 0 || q.kickCooldown > 0) continue;
    const smother = q.isGK && inBox(q.team, b.x, b.y);
    const reach = smother ? 10 : q.human ? 8.5 : 6.5;
    if (dist(q.x, q.y, b.x, b.y) > reach) continue;
    const base = smother ? 0.35 + q.team.cpu.keeper * 0.4 : q.human ? m.scheme.bumpSteal : q.team.cpu.steal;
    const chance = base * (q.team.pace / o.team.pace);
    // The CPU gets fewer goes at a person on the ball.
    q.stealCooldown = !q.human && o.human && !smother ? 0.2 : 0.1;
    if (m.rng.chance(chance)) {
      winBall(m, q, o);
      return;
    }
  }
}

/** q takes the ball off o (a tackle, or a keeper smothering it). */
function winBall(m: Match, q: Player, o: Player): void {
  const b = m.ball;
  const smother = q.isGK && inBox(q.team, b.x, b.y);
  o.stealCooldown = 0.5;
  o.kickCooldown = 0.4;
  o.human?.cancelKick();
  b.take(q);
  q.aiTimer = smother ? m.rng.range(0.8, 1.3) : m.rng.range(0.2, 0.4) * q.team.cpu.reaction;
  if (smother) {
    q.holding = true;
    m.emit({ type: 'save', x: b.x, y: b.y, speed: 0, player: q, caught: true });
  } else {
    m.emit({ type: 'tackle', x: b.x, y: b.y, player: q, other: o });
  }
}

/** Can this player start a slide tackle now? Not at a loose ball right at his feet: that's a kick. */
export function canSlide(m: Match, p: Player): boolean {
  const b = m.ball;
  if (m.phase !== 'play') return false;
  if (b.owner) return b.owner.team !== p.team && !b.owner.holding;
  if (dist(p.x, p.y, b.x, b.y) < 24 && b.z < 18) return false;
  if (b.receiver && b.receiver.team === p.team) return false;
  return true;
}

export function startSlide(m: Match, p: Player): void {
  p.state = 'slide';
  p.slideWon = false;
  p.stateT = 0.45;
  p.vx = p.fx * 200;
  p.vy = p.fy * 200;
  m.emit({ type: 'challenge', x: p.x, y: p.y, player: p });
}

/** A sliding player knocks away any ball his feet reach, bringing down whoever had it. */
export function updateSlide(m: Match, p: Player, dt: number): void {
  p.stateT -= dt;
  const f = Math.exp(-2.2 * dt);
  p.vx *= f;
  p.vy *= f;
  const b = m.ball;
  const feetX = p.x + p.fx * 4;
  const feetY = p.y + p.fy * 4;
  if (p.kickCooldown <= 0 && b.z < 6 && dist(feetX, feetY, b.x, b.y) < 9) {
    const o = b.owner;
    if (!o || (o.team !== p.team && !o.holding)) {
      // Into the back of the dribbler: often a foul, even if the ball is won.
      const fromBehind = !!o && p.fx * o.fx + p.fy * o.fy > 0.75;
      if (o && fromBehind && m.phase === 'play' && !m.rng.chance(BEHIND_CLEAN)) {
        commitFoul(m, p, o, true);
        p.stateT = Math.min(p.stateT, 0.1);
        return;
      }
      p.slideWon = true;
      if (o) {
        o.state = 'down';
        o.stateT = 0.5;
        if (o.human) o.human.charging = false;
      }
      const sp = Math.hypot(p.vx, p.vy);
      b.owner = null;
      b.vx = p.fx * (150 + sp * 0.6) + m.rng.range(-40, 40);
      b.vy = p.fy * (150 + sp * 0.6) + m.rng.range(-40, 40);
      b.vz = 40;
      b.touch(p);
      p.kickCooldown = 0.25;
      m.emit({ type: 'tackle', x: b.x, y: b.y, player: p, other: o ?? undefined });
    }
  }
  // Hitting a player without having got the ball first is a foul.
  if (!p.slideWon && m.phase === 'play') {
    for (const q of m.other(p.team).players) {
      if (q.upright && !q.holding && dist(feetX, feetY, q.x, q.y) < 6 && dist(q.x, q.y, b.x, b.y) < FOUL_BALL_RANGE) {
        commitFoul(m, p, q, p.fx * q.fx + p.fy * q.fy > 0.6);
        p.stateT = Math.min(p.stateT, 0.1);
        break;
      }
    }
  }
  if (p.stateT <= 0) {
    p.state = 'down';
    p.stateT = 0.3;
  }
}

/**
 * A person's standing tackle: a quick step in at the ball with a leg out. If
 * the foot reaches the ball it may win it; either way the player then needs a
 * moment to recover, so a miss costs something and is easy to see.
 */
export function standingTackle(m: Match, p: Player, h: Human): void {
  if (h.tackleCooldown > 0) return;
  const b = m.ball;
  const o = b.owner;
  if (!o || o.holding) return;
  h.tackleCooldown = 0.6;
  // Aim a little ahead of where the ball is going.
  const [nx, ny] = norm(b.x + b.vx * 0.1 - p.x, b.y + b.vy * 0.1 - p.y);
  p.state = 'lunge';
  p.stateT = LUNGE_TIME + LUNGE_RECOVER;
  p.lungeDone = false;
  p.fx = nx;
  p.fy = ny;
  p.vx = nx * LUNGE_SPEED;
  p.vy = ny * LUNGE_SPEED;
  m.emit({ type: 'challenge', x: p.x, y: p.y, player: p });
  // Already close enough to touch it: the foot gets there straight away.
  updateLunge(m, p, 0);
}

/** During a lunge: no steering; the stretched foot gets one go at the ball. */
export function updateLunge(m: Match, p: Player, dt: number): void {
  p.stateT -= dt;
  const bursting = p.stateT > LUNGE_RECOVER;
  const f = Math.exp((bursting ? -4 : -14) * dt);
  p.vx *= f;
  p.vy *= f;
  const b = m.ball;
  const reach = dist(p.x + p.fx * 7, p.y + p.fy * 7, b.x, b.y) < 9 && b.z < 6;
  if (bursting && !p.lungeDone && reach && m.phase === 'play' && p.kickCooldown <= 0) {
    const o = b.owner;
    if (o && o.team !== p.team && !o.holding) {
      p.lungeDone = true;
      if (m.rng.chance(LUNGE_WIN * (p.team.pace / o.team.pace))) {
        p.state = 'run';
        winBall(m, p, o);
        return;
      }
      m.emit({ type: 'whiff', x: b.x, y: b.y, player: p });
    } else if (!o) {
      // Poked a loose ball: it's his.
      p.lungeDone = true;
      p.state = 'run';
      control(m, p);
      return;
    }
  }
  if (p.stateT <= 0) {
    if (!p.lungeDone) m.emit({ type: 'whiff', x: p.x + p.fx * 7, y: p.y + p.fy * 7, player: p });
    p.state = 'run';
  }
}
