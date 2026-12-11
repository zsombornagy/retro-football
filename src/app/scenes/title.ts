import { audio } from '../../engine/audio';
import { drawText, drawTextOutlined } from '../../engine/font';
import type { Scene } from '../../engine/scene';
import { sfx } from '../../game/audio/sfx';
import { music } from '../../game/audio/tunes';
import { VIEW_H, VIEW_W } from '../../game/config';
import { TEAMS, homeKit } from '../../data/teams';
import type { App } from '../app';
import { GREY, Menu, YELLOW, drawBackdrop, drawKit } from '../ui';
import { ControllersScene } from './controllers';
import { HowToScene } from './howto';
import { HALF_OPTIONS } from '../settings';
import { MatchScene } from './match';
import { OptionsScene } from './options';
import { WhatsNewScene } from './whatsnew';
import { LATEST } from '../changelog';

/** A big spinning pixel football, drawn pixel by pixel. */
function drawBigBall(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, spin: number): void {
  // Patch centres: one in the middle and five around it, rotating with the spin.
  const patches: Array<[number, number, number]> = [[Math.sin(spin) * 1.5, Math.cos(spin * 0.7), 2.1]];
  for (let i = 0; i < 5; i++) {
    const a = spin + (i * Math.PI * 2) / 5;
    patches.push([Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85, 1.7]);
  }
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y);
      if (d > r + 0.4) continue;
      let color = '#ffffff';
      if (d > r - 0.6) color = '#10161e';
      else if (patches.some(([px, py, pr]) => Math.hypot(x - px, y - py) < pr)) color = '#2a2f3a';
      else if (x + y > r * 0.6) color = '#c9ced8'; // shading on the lower right
      g.fillStyle = color;
      g.fillRect(cx + x, cy + y, 1, 1);
    }
  }
}

export class TitleScene implements Scene {
  private menu = new Menu(['PLAY', 'PRACTICE', 'HOW TO PLAY', "WHAT'S NEW", 'OPTIONS']);

  constructor(private app: App) {
    sfx.crowd(0);
    music.play('menu');
  }

  update(): void {
    const pick = this.menu.update(this.app.input.menu);
    if (pick === 0) this.app.go(new ControllersScene(this.app));
    else if (pick === 1) this.practice();
    else if (pick === 2) this.app.go(new HowToScene(this.app));
    else if (pick === 3) this.app.go(new WhatsNewScene(this.app));
    else if (pick === 4) this.app.go(new OptionsScene(this.app));
  }

  /** Practice: whoever picked it plays alone with their favourite team, against just a keeper. */
  private practice(): void {
    const app = this.app;
    const s = app.settings;
    const all = app.input.list();
    const device = all.find((d) => d.pressed.a || d.pressed.start) ?? app.playing()[0] ?? all[0];
    if (!device) return;
    const home = TEAMS[s.home];
    const away = TEAMS[s.away === s.home ? (s.home + 1) % TEAMS.length : s.away];
    app.go(
      new MatchScene(app, {
        home,
        away,
        halfSeconds: HALF_OPTIONS[s.halfIdx],
        level: s.level,
        humans: [{ device, side: 0 }],
        scheme: s.controls,
        practice: true,
      }),
    );
  }

  render(g: CanvasRenderingContext2D): void {
    const app = this.app;
    const t = app.t;
    drawBackdrop(g, app);
    const bob = Math.round(Math.sin(t * 2) * 2);
    drawTextOutlined(g, 'PIXEL', VIEW_W / 2 - 14, 16 + bob, '#ffffff', '#10161e', 5, 'center', '#8a1f1f');
    drawTextOutlined(g, 'PITCH', VIEW_W / 2 - 14, 52 - bob, YELLOW, '#10161e', 5, 'center', '#8a1f1f');

    // The ball bounces beside the logo.
    const h = Math.abs(Math.sin(t * 3.2)) * 34;
    const bx = VIEW_W / 2 + 66;
    const floor = 82;
    g.fillStyle = 'rgba(0,0,0,0.35)';
    const sw = Math.round(14 - h / 6);
    g.fillRect(bx - (sw >> 1), floor + 9, sw, 2);
    drawBigBall(g, bx, Math.round(floor - h), 9, t * 4);

    drawText(g, 'RETRO FOOTBALL FOR 1-4 PLAYERS', VIEW_W / 2, 100, GREY, 1, 'center');

    // A little parade of kits running along the bottom.
    for (let i = 0; i < TEAMS.length; i++) {
      const x = ((t * 30 + i * 46) % (VIEW_W + 40)) - 20;
      drawKit(g, homeKit(TEAMS[i]), x, VIEW_H - 12, 1, Math.floor(t * 8 + i) % 4);
    }

    this.menu.draw(g, t, 118, 13);
    if (app.settings.seenVersion !== LATEST && Math.floor(t * 3) % 2 === 0) {
      // A version you haven't read about yet.
      drawTextOutlined(g, 'NEW!', VIEW_W / 2 + 36, 118 + 3 * 13, '#7dff6a', '#10161e', 1);
    }
    drawText(g, 'SELECT = SPACE / ENTER / A BUTTON', VIEW_W / 2, 186, GREY, 1, 'center');
    drawText(g, 'M = MUTE    F11 = FULL SCREEN', VIEW_W / 2, 196, GREY, 1, 'center');
    if (!audio.running && !app.settings.muted && Math.floor(t * 2) % 2 === 0) {
      drawText(g, 'NO SOUND? CLICK THE GAME OR PRESS A KEY', VIEW_W / 2, 112, YELLOW, 1, 'center');
    }
    drawText(g, __BUILD_INFO__, VIEW_W - 3, 3, '#5a6075', 1, 'right', null);
  }
}
