import type { App, Scene } from '../app';
import { sound } from '../core/audio';
import { music } from '../core/music';
import { VIEW_W } from '../core/constants';
import { drawText } from '../core/font';
import type { Match, MatchConfig } from '../game/match';
import { MatchScene } from './match';
import { TeamSelectScene } from './teamselect';
import { TitleScene } from './title';
import { GREY, YELLOW, drawBackdrop, drawKit, drawMenu } from './ui';

const ITEMS = ['REMATCH', 'CHANGE TEAMS', 'MAIN MENU'];

export class ResultScene implements Scene {
  private sel = 0;
  private wait = 0.8; // ignore presses for a moment so nobody skips it by accident

  constructor(
    private app: App,
    private cfg: MatchConfig,
    private match: Match,
  ) {
    sound.crowd(0.03);
    music.play('fulltime');
  }

  update(dt: number): void {
    this.wait -= dt;
    const m = this.app.input.menu;
    if (this.wait > 0) return;
    if (m.up) this.sel = (this.sel + ITEMS.length - 1) % ITEMS.length;
    if (m.down) this.sel = (this.sel + 1) % ITEMS.length;
    if (m.up || m.down) sound.blip();
    if (m.confirm) {
      sound.select();
      if (this.sel === 0) this.app.go(new MatchScene(this.app, this.cfg));
      else if (this.sel === 1) this.app.go(new TeamSelectScene(this.app));
      else this.app.go(new TitleScene(this.app));
    }
  }

  render(g: CanvasRenderingContext2D): void {
    const app = this.app;
    drawBackdrop(g, app);
    const [home, away] = this.match.teams;
    drawText(g, 'FULL TIME', VIEW_W / 2, 16, YELLOW, 2, 'center');
    drawKit(g, home.kit, 70, 80, 3, Math.floor(app.t * 6) % 4);
    drawKit(g, away.kit, 250, 80, 3, Math.floor(app.t * 6 + 2) % 4);
    drawText(g, `${home.score} - ${away.score}`, VIEW_W / 2, 52, '#ffffff', 5, 'center');
    drawText(g, home.data.name, 70, 92, '#ffffff', 1, 'center');
    drawText(g, away.data.name, 250, 92, '#ffffff', 1, 'center');
    const verdict =
      home.score === away.score ? "IT'S A DRAW!" : `${(home.score > away.score ? home : away).data.name} WIN!`;
    drawText(g, verdict, VIEW_W / 2, 112, YELLOW, 1, 'center');
    drawText(g, `MATCH SPONSOR: ${this.match.sponsor.name}`, VIEW_W / 2, 124, GREY, 1, 'center');
    if (this.wait <= 0) drawMenu(g, app, ITEMS, this.sel, 140, 14);
    else drawText(g, '...', VIEW_W / 2, 140, GREY, 1, 'center');
  }
}
