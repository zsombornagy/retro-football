import type { App, Scene } from '../app';
import { sound } from '../core/audio';
import { music } from '../core/music';
import { CX, PITCH_H, VIEW_H, VIEW_W } from '../core/constants';
import { drawText } from '../core/font';
import { dist } from '../core/math';
import { Match, type MatchConfig } from '../game/match';
import { ResultScene } from './result';
import { commentary } from '../core/commentary';
import { TitleScene } from './title';
import { YELLOW, drawMenu } from './ui';

const PAUSE_ITEMS = ['CONTINUE', 'RESTART MATCH', 'QUIT MATCH'];

export class MatchScene implements Scene {
  readonly match: Match;
  private paused = false;
  private sel = 0;

  constructor(
    private app: App,
    private cfg: MatchConfig,
  ) {
    this.match = new Match(cfg);
    sound.crowd(0.06);
    music.play(null);
    app.renderer.hints = app.settings.hints;
    commentary.stop();
    commentary.welcome(this.match);
    this.match.onEvent = (e) => commentary.event(this.match, e);
  }

  update(dt: number): void {
    const app = this.app;
    const menu = app.input.menu;
    if (this.paused) {
      const n = PAUSE_ITEMS.length;
      if (menu.up) this.sel = (this.sel + n - 1) % n;
      if (menu.down) this.sel = (this.sel + 1) % n;
      if (menu.up || menu.down) sound.blip();
      if (menu.pause || menu.back) this.paused = false;
      else if (menu.confirm) {
        sound.select();
        if (this.sel === 0) this.paused = false;
        else if (this.sel === 1) {
          commentary.stop();
          app.go(new MatchScene(app, this.cfg));
        } else {
          commentary.stop();
          app.go(new TitleScene(app));
        }
      }
      return;
    }
    if (menu.pause) {
      this.paused = true;
      this.sel = 0;
      commentary.stop();
      sound.crowd(0.02);
      return;
    }

    const m = this.match;
    m.step(dt);
    commentary.tick(m, dt);
    // The crowd gets louder when the ball is near a goal.
    const near = Math.min(dist(m.ball.x, m.ball.y, CX, 0), dist(m.ball.x, m.ball.y, CX, PITCH_H));
    if (m.phase !== 'goal') sound.crowd(0.05 + (near < 160 ? 0.07 : 0));
    if (m.phase === 'over') app.go(new ResultScene(app, this.cfg, m));
  }

  render(g: CanvasRenderingContext2D, dt: number): void {
    this.app.renderer.draw(g, this.match, this.paused ? 0 : dt);
    if (this.paused) {
      g.fillStyle = 'rgba(8,10,28,0.7)';
      g.fillRect(0, 0, VIEW_W, VIEW_H);
      drawText(g, 'PAUSED', VIEW_W / 2, 70, YELLOW, 3, 'center');
      drawMenu(g, this.app, PAUSE_ITEMS, this.sel, 110, 14);
      drawText(g, __BUILD_INFO__, VIEW_W - 3, VIEW_H - 8, '#5a6075', 1, 'right', null);
    }
  }
}
