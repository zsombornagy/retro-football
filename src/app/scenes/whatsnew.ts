import { drawText } from '../../engine/font';
import type { Scene } from '../../engine/scene';
import { sfx } from '../../game/audio/sfx';
import { music } from '../../game/audio/tunes';
import { VIEW_H, VIEW_W } from '../../game/config';
import type { App } from '../app';
import { LATEST, RELEASES, wrap } from '../changelog';
import { saveSettings } from '../settings';
import { GREY, YELLOW, drawBackdrop } from '../ui';
import { TitleScene } from './title';

type Row = { text: string; color: string; x: number; gap: number };

const TOP = 26;
const BOTTOM = VIEW_H - 22;
const LINE = 8;

/** The changelog, newest first, scrolled with up and down. */
export class WhatsNewScene implements Scene {
  private rows: Row[] = [];
  private scroll = 0;

  constructor(private app: App) {
    music.play('menu');
    for (const r of RELEASES) {
      this.rows.push({ text: `VERSION ${r.version}${r.date ? `   ${r.date}` : ''}`, color: YELLOW, x: 12, gap: 4 });
      for (const item of r.items) {
        wrap(item, VIEW_W - 40).forEach((line, i) => {
          this.rows.push({ text: i === 0 ? `- ${line}` : `  ${line}`, color: '#ffffff', x: 16, gap: 0 });
        });
      }
    }
    // Opening this page counts as having seen what's new.
    if (app.settings.seenVersion !== LATEST) {
      app.settings.seenVersion = LATEST;
      saveSettings(app.settings);
    }
  }

  private get height(): number {
    return this.rows.reduce((h, r) => h + LINE + r.gap, 0);
  }

  update(): void {
    const m = this.app.input.menu;
    const max = Math.max(0, this.height - (BOTTOM - TOP));
    if (m.down) this.scroll = Math.min(max, this.scroll + LINE * 4);
    if (m.up) this.scroll = Math.max(0, this.scroll - LINE * 4);
    if (m.up || m.down) sfx.blip();
    if (m.confirm || m.back) {
      sfx.select();
      this.app.go(new TitleScene(this.app));
    }
  }

  render(g: CanvasRenderingContext2D): void {
    drawBackdrop(g, this.app);
    drawText(g, "WHAT'S NEW", VIEW_W / 2, 6, YELLOW, 2, 'center');
    g.save();
    g.beginPath();
    g.rect(0, TOP - 2, VIEW_W, BOTTOM - TOP + 2);
    g.clip();
    let y = TOP - this.scroll;
    for (const r of this.rows) {
      y += r.gap;
      if (y > TOP - LINE && y < BOTTOM) drawText(g, r.text, r.x, y, r.color);
      y += LINE;
    }
    g.restore();
    const max = Math.max(0, this.height - (BOTTOM - TOP));
    if (max > 0) {
      // Scroll bar on the right.
      const track = BOTTOM - TOP;
      const bar = Math.max(10, (track * track) / this.height);
      g.fillStyle = 'rgba(255,255,255,0.15)';
      g.fillRect(VIEW_W - 6, TOP, 2, track);
      g.fillStyle = YELLOW;
      g.fillRect(VIEW_W - 6, TOP + Math.round((track - bar) * (this.scroll / max)), 2, Math.round(bar));
    }
    drawText(g, max > 0 ? 'UP/DOWN: SCROLL   SPACE / ENTER / A: BACK' : 'PRESS SPACE / ENTER / A TO GO BACK', VIEW_W / 2, VIEW_H - 12, GREY, 1, 'center');
  }
}
