import { drawText } from '../engine/font';
import type { MenuInput } from '../engine/input';
import { sfx } from '../game/audio/sfx';
import { CY, VIEW_H, VIEW_W } from '../game/config';
import type { Kit } from '../data/teams';
import { drawShadow, drawSprite, getSprite } from '../game/render/sprites';
import type { App } from './app';

/** Shared widgets for the menu screens. */

export const YELLOW = '#ffe45a';
export const GREY = '#9aa3b5';
export const WHITE = '#ffffff';

/** The pitch drifting slowly behind a dark overlay. */
export function drawBackdrop(g: CanvasRenderingContext2D, app: App): void {
  const cy = CY + Math.sin(app.t * 0.08) * 330;
  const cx = 280 + Math.sin(app.t * 0.05) * 90;
  app.renderer.drawBackdrop(g, cx, cy);
  g.fillStyle = 'rgba(8,10,28,0.68)';
  g.fillRect(0, 0, VIEW_W, VIEW_H);
}

/** A vertical list of choices: up/down to move, confirm to pick. */
export class Menu {
  sel = 0;

  constructor(public items: string[]) {}

  /** Moves the selection. Returns the picked index when confirmed, else null. */
  update(m: MenuInput): number | null {
    const n = this.items.length;
    if (m.up) this.sel = (this.sel + n - 1) % n;
    if (m.down) this.sel = (this.sel + 1) % n;
    if (m.up || m.down) sfx.blip();
    if (m.confirm) {
      sfx.select();
      return this.sel;
    }
    return null;
  }

  draw(g: CanvasRenderingContext2D, time: number, y: number, gap = 12): void {
    this.items.forEach((label, i) => {
      const active = i === this.sel;
      drawText(g, label, VIEW_W / 2, y + i * gap, active ? YELLOW : WHITE, 1, 'center');
      if (active && Math.floor(time * 4) % 2 === 0) {
        drawText(g, '>', VIEW_W / 2 - label.length * 2 - 10, y + i * gap, YELLOW);
        drawText(g, '<', VIEW_W / 2 + label.length * 2 + 6, y + i * gap, YELLOW);
      }
    });
  }
}

const PREVIEW_LOOK = { skin: '#e0ac69', hair: '#3a2510' };

/** A kit preview: a running player sprite drawn at an integer scale. */
export function drawKit(g: CanvasRenderingContext2D, kit: Kit, x: number, y: number, scale = 2, frame = 0): void {
  g.save();
  g.setTransform(scale, 0, 0, scale, Math.round(x), Math.round(y));
  drawShadow(g, 0, 0);
  drawSprite(g, getSprite(kit, PREVIEW_LOOK, false, 'front', 'run', frame), 0, 0);
  g.restore();
}

/** A team's rating as five little squares. */
export function drawStars(g: CanvasRenderingContext2D, n: number, x: number, y: number): void {
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i < n ? YELLOW : '#3a3f55';
    g.fillRect(x + i * 5, y, 3, 3);
  }
}
