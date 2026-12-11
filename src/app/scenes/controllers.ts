import { drawText } from '../../engine/font';
import type { Scene } from '../../engine/scene';
import { sfx } from '../../game/audio/sfx';
import { music } from '../../game/audio/tunes';
import { VIEW_W } from '../../game/config';
import type { App } from '../app';
import type { Side } from '../settings';
import { GREY, YELLOW, drawBackdrop } from '../ui';
import { TeamSelectScene } from './teamselect';
import { TitleScene } from './title';

const COL_X: Record<Side, number> = { [-1]: 60, 0: 160, 1: 260 };

/** Step one: every keyboard set and gamepad picks a side: home, away, or sitting out. */
export class ControllersScene implements Scene {
  constructor(private app: App) {
    music.play('menu');
  }

  update(): void {
    const app = this.app;
    for (const d of app.input.list()) {
      const s = app.sideOf(d);
      const next = Math.max(-1, Math.min(1, s + (d.nav.right ? 1 : 0) - (d.nav.left ? 1 : 0))) as Side;
      if (next !== s) {
        app.settings.sides[d.id] = next;
        sfx.blip();
      }
    }
    if (app.input.menu.back) {
      app.save();
      app.go(new TitleScene(app));
      return;
    }
    if (app.input.list().some((d) => d.pressed.a)) {
      sfx.select();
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
    const playing = app.playing();
    const primary = app.scheme.primary;
    devices.forEach((d, i) => {
      const side = app.sideOf(d);
      const x = COL_X[side];
      const y = 52 + i * 21;
      const idx = playing.indexOf(d);
      // Marker colours follow the team, chosen on the next screen.
      const color = idx >= 0 ? '#ffffff' : '#5a6075';
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(x - 44, y - 4, 88, 19);
      g.fillStyle = color;
      g.fillRect(x - 44, y - 4, 2, 19);
      g.fillRect(x + 42, y - 4, 2, 19);
      drawText(g, idx >= 0 ? `P${idx + 1} ${d.name}` : d.name, x, y, idx >= 0 ? color : '#ffffff', 1, 'center');
      drawText(g, `${primary.name}: ${app.input.label(d, primary.button)}`, x, y + 7, GREY, 1, 'center', null);
      if (side > -1) drawText(g, '<', x - 52, y + 3, GREY);
      if (side < 1) drawText(g, '>', x + 49, y + 3, GREY);
    });

    for (const sd of [-1, 1] as const) {
      if (!playing.some((d) => app.sideOf(d) === sd)) drawText(g, 'CPU', COL_X[sd], 52 + devices.length * 21, GREY, 1, 'center');
    }

    const pads = devices.filter((d) => d.kind === 'gamepad').length;
    const hint = pads ? `${pads} CONTROLLER${pads > 1 ? 'S' : ''} FOUND` : 'CONTROLLER? PLUG IT IN AND PRESS A BUTTON';
    drawText(g, hint, VIEW_W / 2, 192, GREY, 1, 'center');
    drawText(g, 'EVERYONE: LEFT/RIGHT TO PICK A SIDE', VIEW_W / 2, 204, '#ffffff', 1, 'center');
    drawText(g, 'SPACE/ENTER/A: NEXT (PICK TEAMS)   ESC/B: BACK', VIEW_W / 2, 214, '#ffffff', 1, 'center');
  }
}
