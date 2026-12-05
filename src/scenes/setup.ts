import { HALF_OPTIONS, type App, type Scene } from '../app';
import { sound } from '../core/audio';
import { music } from '../core/music';
import { VIEW_W } from '../core/constants';
import { drawText } from '../core/font';
import { TEAMS, awayKit, homeKit } from '../data/teams';
import { LEVELS } from '../game/match';
import { ControllersScene } from './controllers';
import { TitleScene } from './title';
import { GREY, YELLOW, drawBackdrop, drawKit, drawStars } from './ui';

const ROWS = ['HOME TEAM', 'AWAY TEAM', 'HALF LENGTH', 'CPU LEVEL', 'NEXT'];

export class SetupScene implements Scene {
  private sel = 0;

  constructor(private app: App) {
    music.play('menu');
  }

  update(): void {
    const m = this.app.input.menu;
    const s = this.app.settings;
    if (m.up) this.sel = (this.sel + ROWS.length - 1) % ROWS.length;
    if (m.down) this.sel = (this.sel + 1) % ROWS.length;
    const delta = (m.right ? 1 : 0) - (m.left ? 1 : 0);
    if (delta) {
      const wrap = (v: number, n: number) => (v + delta + n) % n;
      if (this.sel === 0) s.home = wrap(s.home, TEAMS.length);
      if (this.sel === 1) s.away = wrap(s.away, TEAMS.length);
      if (this.sel === 2) s.halfIdx = wrap(s.halfIdx, HALF_OPTIONS.length);
      if (this.sel === 3) s.level = wrap(s.level, LEVELS.length);
    }
    if (m.up || m.down || delta) sound.blip();
    if (m.back) {
      this.app.save();
      this.app.go(new TitleScene(this.app));
    } else if (m.confirm) {
      sound.select();
      if (this.sel === ROWS.length - 1) {
        this.app.save();
        this.app.go(new ControllersScene(this.app));
      } else {
        this.sel++;
      }
    }
  }

  render(g: CanvasRenderingContext2D): void {
    const app = this.app;
    const s = app.settings;
    drawBackdrop(g, app);
    drawText(g, 'MATCH SETUP', VIEW_W / 2, 12, YELLOW, 2, 'center');

    const home = TEAMS[s.home];
    const away = TEAMS[s.away];
    const hk = homeKit(home);
    const ak = awayKit(away, hk);
    const values = [home.name, away.name, `${HALF_OPTIONS[s.halfIdx] / 60} MIN`, LEVELS[s.level].name, ''];
    ROWS.forEach((label, i) => {
      const y = 46 + i * 28;
      const active = i === this.sel;
      if (active) {
        g.fillStyle = 'rgba(255,228,90,0.12)';
        g.fillRect(24, y - 7, VIEW_W - 48, 20);
      }
      const color = active ? YELLOW : '#ffffff';
      if (i === ROWS.length - 1) {
        drawText(g, 'NEXT: CHOOSE PLAYERS >', VIEW_W / 2, y, color, 1, 'center');
        return;
      }
      drawText(g, label, 34, y, active ? YELLOW : GREY);
      drawText(g, `< ${values[i]} >`, 190, y, color, 1, 'center');
      if (i < 2) {
        drawKit(g, i === 0 ? hk : ak, 276, y + 9, 1, active ? Math.floor(app.t * 8) % 4 : 0);
        drawStars(g, (i === 0 ? home : away).rating, 178, y + 8);
      }
    });
    drawText(g, 'UP/DOWN: CHOOSE   LEFT/RIGHT: CHANGE   KICK: NEXT', VIEW_W / 2, 196, GREY, 1, 'center');
  }
}
