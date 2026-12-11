import { clamp, dist, nearest } from '../../engine/math';
import { CX, PEN_SPOT, PITCH_H, PITCH_W } from '../config';
import { assignHuman } from '../control/switching';
import type { CardColor } from './official';
import type { Match } from './match';
import type { Player } from './player';
import { inBox } from './referee';
import { startRestart } from './restarts';
import { FOUL_RED_CHANCE, FOUL_YELLOW_BEHIND, FOUL_YELLOW_OTHER } from './tuning';

/**
 * Fouls and cards. Only slide tackles foul: sliding into a player without
 * getting the ball first, or taking them from behind. The fouled side gets a
 * free kick, or a penalty if it happened in the offender's own box.
 *
 * Cards: from behind is often a yellow, anything else now and then. Bringing
 * down an attacker clean through on goal is a red, and so is a second yellow.
 * A sent-off player leaves the pitch, and their team plays on with one fewer.
 */
export function commitFoul(m: Match, p: Player, v: Player, fromBehind: boolean): void {
  // No referee in practice: tackle all you like.
  if (m.phase !== 'play' || m.cfg.practice) return;
  const x = clamp(v.x, 2, PITCH_W - 2);
  const y = clamp(v.y, 2, PITCH_H - 2);
  v.state = 'down';
  v.stateT = 0.7;
  v.human?.cancelKick();

  let card: CardColor | null = null;
  let second = false;
  if (clearChance(m, v)) card = m.rng.chance(FOUL_RED_CHANCE) ? 'red' : 'yellow';
  else if (m.rng.chance(fromBehind ? FOUL_YELLOW_BEHIND : FOUL_YELLOW_OTHER)) card = 'yellow';
  if (card === 'yellow' && p.booked) {
    card = 'red';
    second = true;
  }
  if (card === 'yellow') p.booked = true;

  const penalty = inBox(p.team, x, y);
  m.emit({ type: 'foul', x, y, player: p, other: v, card: card ?? undefined, second, penalty });
  m.official.showCard(x, y, card);
  if (card === 'red') m.sendOffs.push(p);

  const t = v.team;
  if (penalty) startRestart(m, 'penalty', t, CX, p.team.goalY === 0 ? PEN_SPOT : PITCH_H - PEN_SPOT);
  else startRestart(m, 'freekick', t, x, y);
}

/**
 * Was the fouled player through on goal? They had (or were about to have) the
 * ball in the attacking half, near enough to goal, with no defender other
 * than the keeper goal-side of them.
 */
function clearChance(m: Match, v: Player): boolean {
  const t = v.team;
  const b = m.ball;
  if (dist(b.x, b.y, v.x, v.y) > 20) return false;
  if (t.depthOf(v.y) < 0.7 || dist(v.x, v.y, CX, t.attackGoalY) > 200) return false;
  return !m.other(t).outfield.some((d) => d.upright && t.ahead(d.y, v.y) > 0 && Math.abs(d.x - v.x) < 120);
}

/** Players shown red leave the pitch (done between systems, not mid-loop). */
export function applySendOffs(m: Match): void {
  for (const p of m.sendOffs) sendOff(m, p);
  m.sendOffs.length = 0;
}

function sendOff(m: Match, p: Player): void {
  const t = p.team;
  if (!t.players.includes(p)) return;
  const h = p.human;
  if (h) {
    p.human = null;
    h.player = null;
    const q = nearest(t.outfield.filter((o) => o !== p && !o.human), p.x, p.y);
    if (q) assignHuman(h, q);
  }
  t.players.splice(t.players.indexOf(p), 1);
  m.players.splice(m.players.indexOf(p), 1);
  const b = m.ball;
  if (b.owner === p) b.owner = null;
  if (b.receiver === p) b.receiver = null;
  if (m.chaserOf(t) === p) m.chasers.set(t, null);
  if (m.restart?.called === p) m.restart.called = null;
  if (m.restart?.taker === p) {
    m.restart.taker = nearest(t.outfield, m.restart.x, m.restart.y) ?? t.keeper;
    m.restart.ready = false;
  }
}
