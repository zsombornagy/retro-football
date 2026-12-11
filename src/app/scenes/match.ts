import { drawText } from '../../engine/font';
import type { Scene } from '../../engine/scene';
import { commentary } from '../../game/audio/commentary/commentator';
import { MatchSounds } from '../../game/audio/match-sounds';
import { sfx } from '../../game/audio/sfx';
import { music } from '../../game/audio/tunes';
import { VIEW_H, VIEW_W } from '../../game/config';
import { Match, type MatchConfig } from '../../game/sim/match';
import type { App } from '../app';
import { drawStatsPanel } from '../stats-panel';
import { drawSubtitle } from '../subtitles';
import { Menu, YELLOW } from '../ui';
import { ResultScene } from './result';
import { TitleScene } from './title';

/**
 * Plays a match: steps the simulation, and hooks up everything that reacts
 * to it (renderer, sound effects, commentary). Pausing stops the steps.
 */
export class MatchScene implements Scene {
  readonly match: Match;
  private readonly sounds: MatchSounds;
  private paused = false;
  private pauseMenu: Menu;

  constructor(
    private app: App,
    private cfg: MatchConfig,
  ) {
    this.match = new Match(cfg);
    this.pauseMenu = new Menu(cfg.practice ? ['CONTINUE', 'START AGAIN', 'QUIT PRACTICE'] : ['CONTINUE', 'RESTART MATCH', 'QUIT MATCH']);
    music.play(null);
    // Practice is for learning the buttons: always show what they do.
    app.renderer.hints = app.settings.hints || !!cfg.practice;
    // Listeners first: the opening kick-off event is delivered on the first step.
    app.renderer.attach(this.match);
    this.sounds = new MatchSounds(this.match);
    commentary.stop();
    if (!cfg.practice) commentary.attach(this.match);
  }

  private leave(next: Scene): void {
    this.sounds.detach();
    commentary.detach();
    this.app.go(next);
  }

  update(dt: number): void {
    const app = this.app;
    const menu = app.input.menu;
    if (this.paused) {
      if (menu.pause || menu.back) {
        this.paused = false;
        return;
      }
      const pick = this.pauseMenu.update(menu);
      if (pick === 0) this.paused = false;
      else if (pick === 1) this.leave(new MatchScene(app, this.cfg));
      else if (pick === 2) this.leave(new TitleScene(app));
      return;
    }
    if (menu.pause) {
      this.paused = true;
      this.pauseMenu.sel = 0;
      commentary.stop();
      sfx.crowd(0.02);
      return;
    }

    const m = this.match;
    m.step(dt);
    this.sounds.update();
    commentary.tick(dt);
    if (m.phase === 'over') this.leave(new ResultScene(app, this.cfg, m));
  }

  render(g: CanvasRenderingContext2D, dt: number): void {
    const app = this.app;
    const m = this.match;
    app.renderer.draw(g, m, this.paused ? 0 : dt);
    const sub = app.settings.subtitles && !this.paused ? commentary.subtitle() : null;
    if (sub) {
      // Like a film subtitle, but always above the button hints: room is kept
      // for one hint line per person, so it never covers them or jumps about.
      const hintLines = app.renderer.hints ? m.humans.length : 0;
      drawSubtitle(g, sub.text, sub.voice, VIEW_H - 4 - hintLines * 10);
    }
    if (this.paused) {
      g.fillStyle = 'rgba(8,10,28,0.7)';
      g.fillRect(0, 0, VIEW_W, VIEW_H);
      if (this.cfg.practice) {
        drawText(g, 'PAUSED', VIEW_W / 2, 70, YELLOW, 3, 'center');
        this.pauseMenu.draw(g, this.app.t, 110, 14);
      } else {
        drawText(g, 'PAUSED', VIEW_W / 2, 24, YELLOW, 3, 'center');
        this.pauseMenu.draw(g, this.app.t, 56, 13);
        drawStatsPanel(g, this.match, 114);
      }
      drawText(g, __BUILD_INFO__, VIEW_W - 3, VIEW_H - 8, '#5a6075', 1, 'right', null);
    }
  }
}
