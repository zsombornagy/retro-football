import { HALF_OPTIONS, type App, type Scene, type Side } from '../app';
import { sound } from '../core/audio';
import { music } from '../core/music';
import { HUMAN_COLORS, VIEW_W } from '../core/constants';
import { drawText } from '../core/font';
import type { Device } from '../core/input';
import { TEAMS, awayKit, homeKit } from '../data/teams';
import type { HumanSetup } from '../game/match';
import { MatchScene } from './match';
import { SetupScene } from './setup';
import { GREY, YELLOW, drawBackdrop, drawKit } from './ui';

const COL_X: Record<Side, number> = { [-1]: 60, 0: 160, 1: 260 };

/** Every keyboard set and gamepad picks a side: home, away, or sitting out. */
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
      app.go(new SetupScene(app));
      return;
    }
    if (app.input.list().some((d) => d.aPressed)) {
      sound.select();
      app.save();
      const s = app.settings;
      const humans: HumanSetup[] = this.playing().map((device) => ({ device, side: this.side(device) < 0 ? 0 : 1 }));
      app.go(new MatchScene(app, { home: TEAMS[s.home], away: TEAMS[s.away], halfSeconds: HALF_OPTIONS[s.halfIdx], level: s.level, humans }));
    }
  }

  render(g: CanvasRenderingContext2D): void {
    const app = this.app;
    const s = app.settings;
    drawBackdrop(g, app);
    drawText(g, "WHO'S PLAYING?", VIEW_W / 2, 10, YELLOW, 2, 'center');

    const home = TEAMS[s.home];
    const away = TEAMS[s.away];
    const hk = homeKit(home);
    drawKit(g, hk, COL_X[-1], 52, 2, Math.floor(app.t * 6) % 4);
    drawKit(g, awayKit(away, hk), COL_X[1], 52, 2, Math.floor(app.t * 6 + 2) % 4);
    drawText(g, 'HOME', COL_X[-1], 58, GREY, 1, 'center');
    drawText(g, home.short, COL_X[-1], 66, '#ffffff', 2, 'center');
    drawText(g, 'NOT PLAYING', COL_X[0], 58, GREY, 1, 'center');
    drawText(g, 'AWAY', COL_X[1], 58, GREY, 1, 'center');
    drawText(g, away.short, COL_X[1], 66, '#ffffff', 2, 'center');

    const devices = app.input.list();
    const playing = this.playing();
    devices.forEach((d, i) => {
      const side = this.side(d);
      const x = COL_X[side];
      const y = 86 + i * 16;
      const idx = playing.indexOf(d);
      const color = idx >= 0 ? HUMAN_COLORS[idx % HUMAN_COLORS.length] : '#5a6075';
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(x - 40, y - 4, 80, 13);
      g.fillStyle = color;
      g.fillRect(x - 40, y - 4, 2, 13);
      g.fillRect(x + 38, y - 4, 2, 13);
      const label = idx >= 0 ? `P${idx + 1} ${d.name}` : d.name;
      drawText(g, label, x, y, idx >= 0 ? color : '#ffffff', 1, 'center');
      if (side > -1) drawText(g, '<', x - 48, y, GREY);
      if (side < 1) drawText(g, '>', x + 45, y, GREY);
    });

    for (const sd of [-1, 1] as const) {
      if (!playing.some((d) => this.side(d) === sd)) drawText(g, 'CPU', COL_X[sd], 86 + devices.length * 16, GREY, 1, 'center');
    }

    const pads = devices.filter((d) => d.kind === 'gamepad').length;
    const hint = pads ? `${pads} CONTROLLER${pads > 1 ? 'S' : ''} FOUND` : 'CONTROLLER? PLUG IT IN AND PRESS A BUTTON';
    drawText(g, hint, VIEW_W / 2, 176, GREY, 1, 'center');
    drawText(g, 'LEFT/RIGHT: PICK A SIDE', VIEW_W / 2, 188, '#ffffff', 1, 'center');
    drawText(g, 'KICK: START MATCH    ESC / B: BACK', VIEW_W / 2, 198, '#ffffff', 1, 'center');
  }
}
