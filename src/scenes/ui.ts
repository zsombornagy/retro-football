import type { App } from '../app';
import { CY, VIEW_H, VIEW_W } from '../core/constants';
import { drawText } from '../core/font';
import type { Kit } from '../data/teams';
import { drawShadow, drawSprite, getSprite } from '../game/sprites';

export const YELLOW = '#ffe45a';
export const GREY = '#9aa3b5';

/** The pitch drifting slowly behind a dark overlay. */
export function drawBackdrop(g: CanvasRenderingContext2D, app: App): void {
  const cy = CY + Math.sin(app.t * 0.08) * 330;
  const cx = 280 + Math.sin(app.t * 0.05) * 90;
  app.renderer.drawPitch(g, cx, cy);
  g.fillStyle = 'rgba(8,10,28,0.68)';
  g.fillRect(0, 0, VIEW_W, VIEW_H);
}

export function drawMenu(g: CanvasRenderingContext2D, app: App, items: string[], sel: number, y: number, gap = 12): void {
  items.forEach((label, i) => {
    const active = i === sel;
    const color = active ? YELLOW : '#ffffff';
    drawText(g, label, VIEW_W / 2, y + i * gap, color, 1, 'center');
    if (active && Math.floor(app.t * 4) % 2 === 0) {
      drawText(g, '>', VIEW_W / 2 - label.length * 2 - 10, y + i * gap, YELLOW, 1, 'left');
      drawText(g, '<', VIEW_W / 2 + label.length * 2 + 6, y + i * gap, YELLOW, 1, 'left');
    }
  });
}

/** A kit preview: a player sprite drawn at an integer scale. */
export function drawKit(g: CanvasRenderingContext2D, kit: Kit, x: number, y: number, scale = 2, frame = 0): void {
  g.save();
  g.setTransform(scale, 0, 0, scale, Math.round(x), Math.round(y));
  drawShadow(g, 0, 0);
  drawSprite(g, getSprite(kit, '#e0ac69', '#3a2510', false, 'front', 'run', frame), 0, 0);
  g.restore();
}

export function drawStars(g: CanvasRenderingContext2D, n: number, x: number, y: number): void {
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i < n ? YELLOW : '#3a3f55';
    g.fillRect(x + i * 5, y, 3, 3);
  }
}
