import { drawText, textWidth } from '../../engine/font';
import type { Button, Device } from '../../engine/input';
import { PITCH_H, PITCH_W, VIEW_H, VIEW_W } from '../config';
import type { Match } from '../sim/match';

/**
 * The heads-up display, drawn in screen space over everything else:
 * scoreboard, clock, the name of the player on the ball, radar, and a hint
 * bar per person naming their own buttons.
 */

const PANEL = '#10141f';
const PANEL_EDGE = '#2c3350';

export type ButtonLabeler = (d: Device, b: Button) => string;

export function drawScoreboard(g: CanvasRenderingContext2D, m: Match): void {
  const [home, away] = m.teams;
  // Team colour tabs either side of the score.
  const text = `${home.data.short} ${home.score}-${away.score} ${away.data.short}`;
  const w = textWidth(text) + 22;
  g.fillStyle = PANEL;
  g.fillRect(3, 3, w, 13);
  g.fillStyle = PANEL_EDGE;
  g.fillRect(4, 4, w - 2, 1);
  for (const [t, x] of [[home, 5], [away, w - 5]] as const) {
    g.fillStyle = t.kit.shirt;
    g.fillRect(x, 6, 4, 8);
    g.fillStyle = t.kit.shirt2;
    g.fillRect(x, 13, 4, 1);
  }
  drawText(g, text, 3 + w / 2, 7, '#ffffff', 1, 'center');

  // Clock with the half underneath, and the added time once it has been shown.
  const clock = m.cfg.practice ? 'PRACTICE' : m.clockLabel();
  const half = m.cfg.practice ? '' : m.half === 1 ? '1ST' : '2ND';
  const added = m.added ? ` +${m.added}` : '';
  const cw = Math.max(textWidth(clock), textWidth(half + added)) + 8;
  g.fillStyle = PANEL;
  g.fillRect(VIEW_W - cw - 3, 3, cw, half ? 19 : 12);
  g.fillStyle = PANEL_EDGE;
  g.fillRect(VIEW_W - cw - 2, 4, cw - 2, 1);
  drawText(g, clock, VIEW_W - 7, 7, '#ffe45a', 1, 'right');
  if (!half) return;
  drawText(g, half, VIEW_W - 7 - textWidth(added), 14, '#8a92aa', 1, 'right', null);
  if (added) drawText(g, added, VIEW_W - 7, 14, '#5aff7a', 1, 'right', null);
}

/** The ball carrier's shirt number and name, top middle. */
export function drawCarrier(g: CanvasRenderingContext2D, m: Match): void {
  const o = m.ball.owner;
  if (!o || (m.phase !== 'play' && m.phase !== 'restart')) return;
  const label = `${o.index + 1} ${o.name}`;
  const lw = textWidth(label) + 8;
  const x = Math.round(VIEW_W / 2 - lw / 2);
  g.fillStyle = 'rgba(16,20,31,0.8)';
  g.fillRect(x, 3, lw, 9);
  g.fillStyle = o.team.kit.shirt;
  g.fillRect(x, 3, 2, 9);
  drawText(g, label, VIEW_W / 2 + 1, 5, '#ffffff', 1, 'center', null);
}

/** The whole pitch in miniature, bottom right: dots for players, a blinking ball. */
export function drawRadar(g: CanvasRenderingContext2D, m: Match, time: number): void {
  const w = 36;
  const h = 56;
  const x0 = VIEW_W - w - 4;
  const y0 = VIEW_H - h - 4;
  const sx = w / PITCH_W;
  const sy = h / PITCH_H;
  const grass = 'rgba(40,90,40,0.85)';
  g.fillStyle = PANEL;
  g.fillRect(x0 - 1, y0 - 1, w + 2, h + 2);
  g.fillStyle = grass;
  g.fillRect(x0, y0, w, h);
  // Halfway line and the two boxes.
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fillRect(x0, y0 + h / 2, w, 1);
  g.fillRect(x0 + w / 2 - 5, y0, 11, 4);
  g.fillRect(x0 + w / 2 - 5, y0 + h - 4, 11, 4);
  g.fillStyle = grass;
  g.fillRect(x0 + w / 2 - 4, y0, 9, 3);
  g.fillRect(x0 + w / 2 - 4, y0 + h - 3, 9, 3);
  // The goal each person attacks glows in their colour.
  if (Math.floor(time * 2) % 2 === 0) {
    for (const hm of m.humans) {
      g.fillStyle = hm.color;
      g.fillRect(x0 + w / 2 - 5, hm.team.attackGoalY === 0 ? y0 - 1 : y0 + h, 11, 1);
      g.fillRect(x0 + w / 2 - 5, hm.team.attackGoalY === 0 ? y0 : y0 + h - 1, 1, 1);
      g.fillRect(x0 + w / 2 + 5, hm.team.attackGoalY === 0 ? y0 : y0 + h - 1, 1, 1);
    }
  }
  for (const p of m.players) {
    if (p.human) continue;
    g.fillStyle = p.team.kit.shirt;
    g.fillRect(Math.round(x0 + p.x * sx), Math.round(y0 + p.y * sy), 1, 1);
  }
  // People on top: a bigger dot in their marker colour with a dark edge.
  for (const h of m.humans) {
    const p = h.player;
    if (!p) continue;
    const px = Math.round(x0 + p.x * sx);
    const py = Math.round(y0 + p.y * sy);
    g.fillStyle = '#10141f';
    g.fillRect(px - 1, py - 1, 4, 4);
    g.fillStyle = h.color;
    g.fillRect(px, py, 2, 2);
  }
  if (Math.floor(time * 6) % 2) {
    g.fillStyle = '#ffffff';
    g.fillRect(Math.round(x0 + m.ball.x * sx), Math.round(y0 + m.ball.y * sy), 1, 1);
  }
}

/** One line per person, bottom left: what their buttons do right now, named after their own keys or pad. */
export function drawHints(g: CanvasRenderingContext2D, m: Match, label: ButtonLabeler): void {
  let y = VIEW_H - 10;
  const many = m.humans.length > 1;
  for (let i = m.humans.length - 1; i >= 0; i--) {
    const h = m.humans[i];
    const text = m.scheme.hint(m, h, (b) => label(h.device, b));
    if (!text) continue;
    const tag = many ? `P${h.number} ` : '';
    const w = textWidth(tag + text) + 6;
    g.fillStyle = 'rgba(16,20,31,0.78)';
    g.fillRect(3, y - 2, w, 9);
    g.fillStyle = h.color;
    g.fillRect(3, y - 2, 1, 9);
    if (tag) drawText(g, tag, 6, y, h.color, 1, 'left', null);
    drawText(g, text, 6 + textWidth(tag), y, '#ffffff', 1, 'left', null);
    y -= 10;
  }
}
