import { drawTextOutlined } from '../../engine/font';
import { aimOf } from '../control/modern';
import { switchTarget } from '../control/switching';
import type { RestartType } from '../sim/events';
import type { Human } from '../sim/human';
import type { Match } from '../sim/match';
import { assistedTarget } from '../sim/passing';
import type { Player } from '../sim/player';
import { MAX_CHARGE } from '../sim/tuning';
import type { ButtonLabeler } from './hud';

/**
 * Markers drawn over the players, in world space: the arrow over each
 * person's player, the pass-target ring, who the change-player button would
 * switch to, power and stamina bars, and shout-outs ("HERE!", "RUN!", "THROW!").
 */

const INK = '#10161e';

/** Pixels of a 15x7 ellipse, the pass-target ring. */
const RING: Array<[number, number]> = (() => {
  const pts = new Set<string>();
  for (let a = 0; a < Math.PI * 2; a += 0.05) pts.add(`${Math.round(Math.cos(a) * 7)},${Math.round(Math.sin(a) * 3)}`);
  return [...pts].map((k) => k.split(',').map(Number) as [number, number]);
})();

/** Where a person's pass would go right now (modern controls), for the ring. */
export function previewPass(m: Match, h: Human): Player | null {
  const p = h.player;
  if (m.scheme.id !== 'modern' || !p || m.ball.owner !== p || p.holding) return null;
  if (m.phase !== 'play' && m.phase !== 'restart') return null;
  const [dx, dy] = aimOf(h, p);
  return assistedTarget(m, p, dx, dy);
}

/** What the taker is told to do, over their head. */
const TAKE: Record<RestartType, string> = { kickoff: 'KICK OFF!', throwin: 'THROW!', corner: 'CORNER!', goalkick: 'KICK!' };

export function drawMarkers(g: CanvasRenderingContext2D, m: Match, ox: number, oy: number, time: number, label: ButtonLabeler): void {
  const bob5 = Math.floor(time * 5) % 2;
  const shout = (p: Player, text: string) =>
    drawTextOutlined(g, text, Math.round(p.x - ox), Math.round(p.y - oy) - 28 - bob5, '#ffe45a', INK, 1, 'center');

  // A teammate called over for a short set piece waves for the ball.
  const called = m.phase === 'restart' ? m.restart?.called : null;
  if (called) shout(called, 'HERE!');
  // Teammates asked to make a run.
  for (const p of m.players) {
    if (p.runT > 0 && !p.human && m.ball.owner?.team === p.team && p.team.humans.length) shout(p, 'RUN!');
  }

  for (const h of m.humans) {
    const q = previewPass(m, h);
    if (q) drawPassTarget(g, h, Math.round(q.x - ox), Math.round(q.y - oy), bob5);
    const s = switchTarget(m, h);
    if (s) drawSwitchTarget(g, h, Math.round(s.x - ox), Math.round(s.y - oy), label(h.device, m.scheme.switchButton));
  }
  for (const h of m.humans) {
    const p = h.player;
    if (p) drawPersonMarker(g, m, h, p, Math.round(p.x - ox), Math.round(p.y - oy), time);
  }
}

/** An outlined ellipse round the receiver's feet and a small arrow above them. */
function drawPassTarget(g: CanvasRenderingContext2D, h: Human, qx: number, qy: number, bob: number): void {
  for (const [color, dy] of [[INK, 1], [h.color, 0]] as const) {
    g.fillStyle = color;
    for (const [ex, ey] of RING) g.fillRect(qx + ex, qy + ey + dy, 1, 1);
  }
  const ay = qy - 30 - bob;
  g.fillStyle = INK;
  g.fillRect(qx - 3, ay - 1, 7, 4);
  g.fillStyle = h.color;
  g.fillRect(qx - 2, ay, 5, 1);
  g.fillRect(qx - 1, ay + 1, 3, 1);
  g.fillRect(qx, ay + 2, 1, 1);
}

/**
 * The player the change-player button would switch to: a small hollow
 * arrow in the person's colour with the button's name beside it. Kept quieter
 * than the solid arrow over the player they control now.
 */
function drawSwitchTarget(g: CanvasRenderingContext2D, h: Human, sx: number, sy: number, button: string): void {
  const ty = sy - 21;
  g.fillStyle = INK;
  g.fillRect(sx - 4, ty - 1, 9, 5);
  g.fillStyle = h.color;
  g.fillRect(sx - 3, ty, 7, 1);
  g.fillRect(sx - 3, ty, 1, 1);
  g.fillRect(sx - 2, ty + 1, 1, 1);
  g.fillRect(sx + 2, ty + 1, 1, 1);
  g.fillRect(sx - 1, ty + 2, 1, 1);
  g.fillRect(sx + 1, ty + 2, 1, 1);
  g.fillRect(sx, ty + 3, 1, 1);
  drawTextOutlined(g, button, sx + 6, ty - 2, h.color, INK, 1);
}

/** The bobbing arrow over a person's player, their number, and their power and stamina bars. */
function drawPersonMarker(g: CanvasRenderingContext2D, m: Match, h: Human, p: Player, sx: number, sy: number, time: number): void {
  const ty = sy - 22 - (Math.floor(time * 4) % 2);
  g.fillStyle = INK;
  g.fillRect(sx - 4, ty - 1, 9, 2);
  g.fillRect(sx - 3, ty + 1, 7, 1);
  g.fillRect(sx - 2, ty + 2, 5, 1);
  g.fillRect(sx - 1, ty + 3, 3, 1);
  g.fillStyle = h.color;
  g.fillRect(sx - 3, ty, 7, 1);
  g.fillRect(sx - 2, ty + 1, 5, 1);
  g.fillRect(sx - 1, ty + 2, 3, 1);
  if (m.humans.length > 1) drawTextOutlined(g, String(h.number), sx + 5, ty - 3, h.color, INK, 1);
  const r = m.restart;
  if (m.phase === 'restart' && r?.ready && r.taker === p && Math.floor(time * 3) % 2 === 0) {
    drawTextOutlined(g, TAKE[r.type], sx, ty - 9, '#ffffff', INK, 1, 'center');
  }
  if (p.stamina < 0.98) {
    // Sprint energy under the player.
    g.fillStyle = INK;
    g.fillRect(sx - 6, sy + 3, 13, 3);
    g.fillStyle = p.stamina > 0.3 ? '#5ad7ff' : '#ff6a4a';
    g.fillRect(sx - 5, sy + 4, Math.max(1, Math.round(p.stamina * 11)), 1);
  }
  if (h.charging) {
    // Kick power: yellow, orange, red.
    const w = Math.round(Math.min(1, h.charge / MAX_CHARGE) * 11);
    g.fillStyle = INK;
    g.fillRect(sx - 7, sy - 18, 15, 4);
    g.fillStyle = '#3a4058';
    g.fillRect(sx - 6, sy - 17, 13, 2);
    g.fillStyle = w > 8 ? '#ff4040' : w > 4 ? '#ffb020' : '#ffff40';
    g.fillRect(sx - 6, sy - 17, w + 2, 2);
  }
}
