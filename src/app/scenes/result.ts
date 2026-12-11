import { drawText } from '../../engine/font';
import type { Scene } from '../../engine/scene';
import { sfx } from '../../game/audio/sfx';
import { music } from '../../game/audio/tunes';
import { VIEW_W } from '../../game/config';
import type { Match, MatchConfig } from '../../game/sim/match';
import type { App } from '../app';
import { drawScorers, drawStatsPanel } from '../stats-panel';
import { GREY, Menu, YELLOW, drawBackdrop, drawKit } from '../ui';
import { MatchScene } from './match';
import { TeamSelectScene } from './teamselect';
import { TitleScene } from './title';

export class ResultScene implements Scene {
  private menu = new Menu(['REMATCH', 'CHANGE TEAMS', 'MAIN MENU']);
  private wait = 0.8; // ignore presses for a moment so nobody skips it by accident

  constructor(
    private app: App,
    private cfg: MatchConfig,
    private match: Match,
  ) {
    sfx.crowd(0.03);
    music.play('fulltime');
  }

  update(dt: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    const pick = this.menu.update(this.app.input.menu);
    if (pick === 0) this.app.go(new MatchScene(this.app, { ...this.cfg, seed: undefined }));
    else if (pick === 1) this.app.go(new TeamSelectScene(this.app));
    else if (pick === 2) this.app.go(new TitleScene(this.app));
  }

  render(g: CanvasRenderingContext2D): void {
    const app = this.app;
    const m = this.match;
    drawBackdrop(g, app);
    const [home, away] = m.teams;
    drawText(g, 'FULL TIME', VIEW_W / 2, 8, YELLOW, 2, 'center');
    drawKit(g, home.kit, 60, 50, 3, Math.floor(app.t * 6) % 4);
    drawKit(g, away.kit, 260, 50, 3, Math.floor(app.t * 6 + 2) % 4);
    drawText(g, `${home.score} - ${away.score}`, VIEW_W / 2, 28, '#ffffff', 5, 'center');
    drawText(g, home.data.name, 60, 62, '#ffffff', 1, 'center');
    drawText(g, away.data.name, 260, 62, '#ffffff', 1, 'center');
    drawScorers(g, m.stats.goals, 0, 60, 72);
    drawScorers(g, m.stats.goals, 1, 260, 72);
    const verdict = home.score === away.score ? "IT'S A DRAW!" : `${(home.score > away.score ? home : away).data.name} WIN!`;
    drawText(g, verdict, VIEW_W / 2, 64, YELLOW, 1, 'center');
    drawText(g, `SPONSOR: ${m.sponsor.name}`, VIEW_W / 2, 76, GREY, 1, 'center', null);
    drawStatsPanel(g, m, 104);
    if (this.wait <= 0) this.menu.draw(g, app.t, 210, 10);
    else drawText(g, '...', VIEW_W / 2, 210, GREY, 1, 'center');
  }
}
