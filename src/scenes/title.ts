import type { App, Scene } from '../app';
import { sound } from '../core/audio';
import { VIEW_H, VIEW_W } from '../core/constants';
import { drawText } from '../core/font';
import { TEAMS, homeKit } from '../data/teams';
import { HowToScene } from './howto';
import { SetupScene } from './setup';
import { GREY, YELLOW, drawBackdrop, drawKit, drawMenu } from './ui';

export class TitleScene implements Scene {
  private sel = 0;

  constructor(private app: App) {
    sound.crowd(0);
  }

  private items(): string[] {
    return ['PLAY', 'HOW TO PLAY', `SOUND: ${this.app.settings.muted ? 'OFF' : 'ON'}`];
  }

  update(): void {
    const m = this.app.input.menu;
    const n = this.items().length;
    if (m.up) this.sel = (this.sel + n - 1) % n;
    if (m.down) this.sel = (this.sel + 1) % n;
    if (m.up || m.down) sound.blip();
    if (m.confirm) {
      sound.select();
      if (this.sel === 0) this.app.go(new SetupScene(this.app));
      else if (this.sel === 1) this.app.go(new HowToScene(this.app));
      else this.app.toggleMute();
    }
  }

  render(g: CanvasRenderingContext2D): void {
    const app = this.app;
    drawBackdrop(g, app);
    const bob = Math.round(Math.sin(app.t * 2) * 2);
    drawText(g, 'PIXEL', VIEW_W / 2, 22 + bob, '#ffffff', 5, 'center', '#8a1f1f');
    drawText(g, 'PITCH', VIEW_W / 2, 60 - bob, YELLOW, 5, 'center', '#8a1f1f');
    drawText(g, 'RETRO FOOTBALL FOR 1-4 PLAYERS', VIEW_W / 2, 100, GREY, 1, 'center');

    // A little parade of kits running along the bottom.
    for (let i = 0; i < TEAMS.length; i++) {
      const x = ((app.t * 30 + i * 46) % (VIEW_W + 40)) - 20;
      drawKit(g, homeKit(TEAMS[i]), x, VIEW_H - 14, 1, Math.floor(app.t * 8 + i) % 4);
    }

    drawMenu(g, app, this.items(), this.sel, 132, 14);
    drawText(g, 'KICK = SPACE / ENTER / A BUTTON', VIEW_W / 2, 186, GREY, 1, 'center');
    drawText(g, 'M = MUTE    F11 = FULL SCREEN', VIEW_W / 2, 196, GREY, 1, 'center');
  }
}
