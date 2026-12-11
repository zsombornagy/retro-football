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

type Pixels = ReadonlyArray<readonly [number, number]>;

/** A downward-pointing triangle, `w` pixels wide at the top (odd). */
function triangle(w: number, hollow = false): Pixels {
  const px: Array<[number, number]> = [];
  for (let row = 0, half = (w - 1) / 2; half >= 0; row++, half--) {
    for (let x = -half; x <= half; x++) if (!hollow || row === 0 || Math.abs(x) === half) px.push([x, row]);
  }
  return px;
}

const ARROW = triangle(7);
const ARROW_HOLLOW = triangle(7, true);
const ARROW_SMALL = triangle(5);

/**
 * Draws a little pixel shape with a dark outline that hugs it, so there is no
 * box around it: the outline is the shape grown by one pixel in each direction.
 * `outlineOf` is the solid shape to outline (for a hollow arrow, the full one),
 * so the inside of a hollow shape stays see-through.
 */
function drawShape(g: CanvasRenderingContext2D, x: number, y: number, color: string, shape: Pixels, outlineOf: Pixels = shape, flip = false): void {
  const fy = flip ? -1 : 1;
  const solid = new Set(outlineOf.map(([a, b]) => `${a},${b}`));
  g.fillStyle = INK;
  for (const [a, b] of outlineOf) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (!solid.has(`${a + dx},${b + dy}`)) g.fillRect(x + a + dx, y + (b + dy) * fy, 1, 1);
    }
  }
  g.fillStyle = color;
  for (const [a, b] of shape) g.fillRect(x + a, y + b * fy, 1, 1);
}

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
const TAKE: Record<RestartType, string> = { kickoff: 'KICK OFF!', throwin: 'THROW!', corner: 'CORNER!', goalkick: 'KICK!', freekick: 'FREE KICK!', penalty: 'PENALTY!' };

/**
 * @param attackHint seconds left of showing which way each person attacks
 *   (set at every kick-off, so the start of each half and after goals).
 */
export function drawMarkers(g: CanvasRenderingContext2D, m: Match, ox: number, oy: number, time: number, label: ButtonLabeler, attackHint = 0): void {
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
    if (!p) continue;
    const r = m.restart;
    if (m.phase === 'restart' && r?.ready && r.taker === p && (r.type === 'freekick' || r.type === 'penalty')) {
      drawAimLine(g, m, h, p, ox, oy, time);
    }
    drawPersonMarker(g, m, h, p, Math.round(p.x - ox), Math.round(p.y - oy), time);
    if (attackHint > 0) drawAttackHint(g, h, p, Math.round(p.x - ox), Math.round(p.y - oy), time);
  }
}

/**
 * Free kicks and penalties: a dotted line from the ball the way the taker is
 * aiming. It grows as the kick is charged; at a penalty it runs to the goal line.
 */
function drawAimLine(g: CanvasRenderingContext2D, m: Match, h: Human, p: Player, ox: number, oy: number, time: number): void {
  const b = m.ball;
  const r = m.restart!;
  const power = h.charging ? Math.min(1, h.charge / MAX_CHARGE) : 0;
  const toLine = p.fy ? (p.team.attackGoalY - b.y) / p.fy : Infinity;
  const len = r.type === 'penalty' && toLine > 0 ? toLine : 45 + power * 150;
  const crawl = Math.floor(time * 12) % 5;
  for (let d = 6 + crawl; d < len; d += 5) {
    const x = Math.round(b.x + p.fx * d - ox);
    const y = Math.round(b.y + p.fy * d - oy);
    g.fillStyle = INK;
    g.fillRect(x - 1, y - 1, 3, 3);
    g.fillStyle = d > len - 12 ? '#ffffff' : h.color;
    g.fillRect(x, y, 1, 1);
  }
}

/** Two chevrons in front of a person's player, pointing at the goal they attack, with "ATTACK". */
function drawAttackHint(g: CanvasRenderingContext2D, h: Human, p: Player, sx: number, sy: number, time: number): void {
  const dir = p.team.attackDir;
  const step = Math.floor(time * 4) % 3;
  const y0 = sy + (dir > 0 ? 8 : -30) + dir * step;
  drawShape(g, sx, y0, h.color, ARROW, ARROW, dir < 0);
  drawShape(g, sx, y0 + dir * 5, h.color, ARROW, ARROW, dir < 0);
  drawTextOutlined(g, 'ATTACK', sx + 7, y0 + (dir > 0 ? 1 : -5), h.color, INK, 1);
}

/** An outlined ellipse round the receiver's feet and a small arrow above them. */
function drawPassTarget(g: CanvasRenderingContext2D, h: Human, qx: number, qy: number, bob: number): void {
  for (const [color, dy] of [[INK, 1], [h.color, 0]] as const) {
    g.fillStyle = color;
    for (const [ex, ey] of RING) g.fillRect(qx + ex, qy + ey + dy, 1, 1);
  }
  drawShape(g, qx, qy - 30 - bob, h.color, ARROW_SMALL);
}

/**
 * The player the change-player button would switch to: a small hollow
 * arrow in the person's colour with the button's name beside it. Kept quieter
 * than the solid arrow over the player they control now.
 */
function drawSwitchTarget(g: CanvasRenderingContext2D, h: Human, sx: number, sy: number, button: string): void {
  const ty = sy - 21;
  drawShape(g, sx, ty, h.color, ARROW_HOLLOW, ARROW);
  drawTextOutlined(g, button, sx + 6, ty - 2, h.color, INK, 1);
}

/** The bobbing arrow over a person's player, their number, and their power and stamina bars. */
function drawPersonMarker(g: CanvasRenderingContext2D, m: Match, h: Human, p: Player, sx: number, sy: number, time: number): void {
  const ty = sy - 22 - (Math.floor(time * 4) % 2);
  drawShape(g, sx, ty, h.color, ARROW);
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
