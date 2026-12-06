import type { App, Scene, Side } from '../app';
import { sound } from '../core/audio';
import { HUMAN_COLORS, VIEW_W } from '../core/constants';
import { drawText } from '../core/font';
import { buttonNames, type Device } from '../core/input';
import { music } from '../core/music';
import { TeamSelectScene } from './teamselect';
import { TitleScene } from './title';
import { GREY, YELLOW, drawBackdrop } from './ui';

const COL_X: Record<Side, number> = { [-1]: 60, 0: 160, 1: 260 };

/** Step one: every keyboard set and gamepad picks a side: home, away, or sitting out. */
export class ControllersScene implements Scene {
  constructor(private app: App) {
    music.play('menu');
  }

  private side(d: Device): Side {
    return this.app.settings.sides[d.id] ?? 0;
  }

  private playing(): Device[] {
    return this.app.input.list().filter((d) => this.side(d) !== 0);
  }

  update(): void {
    const app = this.app;
    for (const d of app.input.list()) {
      const s = this.side(d);
      const next = Math.max(-1, Math.min(1, s + (d.right ? 1 : 0) - (d.left ? 1 : 0))) as Side;
      if (next !== s) {
        app.settings.sides[d.id] = next;
        sound.blip();
      }
    }
    if (app.input.menu.back) {
      app.save();
      app.go(new TitleScene(app));
      return;
    }
    if (app.input.list().some((d) => d.aPressed)) {
      sound.select();
      app.save();
      app.go(new TeamSelectScene(app));
    }
  }

  render(g: CanvasRenderingContext2D): void {
    const app = this.app;
    drawBackdrop(g, app);
    drawText(g, "WHO'S PLAYING?", VIEW_W / 2, 10, YELLOW, 2, 'center');
    drawText(g, 'HOME', COL_X[-1], 36, YELLOW, 1, 'center');
    drawText(g, 'NOT PLAYING', COL_X[0], 36, GREY, 1, 'center');
    drawText(g, 'AWAY', COL_X[1], 36, YELLOW, 1, 'center');

    const devices = app.input.list();
    const playing = this.playing();
    devices.forEach((d, i) => {
      const side = this.side(d);
      const x = COL_X[side];
      const y = 52 + i * 21;
      const idx = playing.indexOf(d);
      const color = idx >= 0 ? HUMAN_COLORS[idx % HUMAN_COLORS.length] : '#5a6075';
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(x - 44, y - 4, 88, 19);
      g.fillStyle = color;
      g.fillRect(x - 44, y - 4, 2, 19);
      g.fillRect(x + 42, y - 4, 2, 19);
      const label = idx >= 0 ? `P${idx + 1} ${d.name}` : d.name;
      drawText(g, label, x, y, idx >= 0 ? color : '#ffffff', 1, 'center');
      const n = buttonNames(d);
      drawText(g, app.settings.controls === 'modern' ? `PASS: ${n.pass}` : `KICK: ${n.kick}`, x, y + 7, GREY, 1, 'center', null);
      if (side > -1) drawText(g, '<', x - 52, y + 3, GREY);
      if (side < 1) drawText(g, '>', x + 49, y + 3, GREY);
    });

    for (const sd of [-1, 1] as const) {
      if (!playing.some((d) => this.side(d) === sd)) drawText(g, 'CPU', COL_X[sd], 52 + devices.length * 21, GREY, 1, 'center');
    }

    const pads = devices.filter((d) => d.kind === 'gamepad').length;
    const hint = pads ? `${pads} CONTROLLER${pads > 1 ? 'S' : ''} FOUND` : 'CONTROLLER? PLUG IT IN AND PRESS A BUTTON';
    drawText(g, hint, VIEW_W / 2, 192, GREY, 1, 'center');
    drawText(g, 'EVERYONE: LEFT/RIGHT TO PICK A SIDE', VIEW_W / 2, 204, '#ffffff', 1, 'center');
    drawText(g, 'SPACE/ENTER/A: NEXT (PICK TEAMS)   ESC/B: BACK', VIEW_W / 2, 214, '#ffffff', 1, 'center');
  }
}
