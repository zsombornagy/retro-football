import { HALF_OPTIONS, type App, type Scene } from '../app';
import { sound } from '../core/audio';
import { commentary } from '../core/commentary';
import { VIEW_W } from '../core/constants';
import { drawText } from '../core/font';
import { music } from '../core/music';
import { LEVELS } from '../game/match';
import { TitleScene } from './title';
import { GREY, YELLOW, drawBackdrop } from './ui';

const onOff = (v: boolean) => (v ? 'ON' : 'OFF');

export class OptionsScene implements Scene {
  private sel = 0;

  constructor(private app: App) {
    music.play('menu');
  }

  private rows(): Array<[string, string]> {
    const s = this.app.settings;
    return [
      ['CONTROLS', s.controls === 'modern' ? 'MODERN' : 'CLASSIC'],
      ['HALF LENGTH', `${HALF_OPTIONS[s.halfIdx] / 60} MIN`],
      ['CPU LEVEL', LEVELS[s.level].name],
      ['BUTTON HINTS', onOff(s.hints)],
      ['COMMENTARY', commentary.available ? onOff(s.commentary) : 'NOT IN THIS BROWSER'],
      ['MUSIC', onOff(s.music)],
      ['SOUND', onOff(!s.muted)],
      ['BACK', ''],
    ];
  }

  update(): void {
    const app = this.app;
    const m = app.input.menu;
    const s = app.settings;
    const n = this.rows().length;
    if (m.up) this.sel = (this.sel + n - 1) % n;
    if (m.down) this.sel = (this.sel + 1) % n;
    const delta = (m.right ? 1 : 0) - (m.left ? 1 : 0);
    const change = delta || (m.confirm && this.sel < n - 1);
    if (change) {
      const d = delta || 1;
      const wrap = (v: number, k: number) => (v + d + k) % k;
      switch (this.sel) {
        case 0:
          s.controls = s.controls === 'modern' ? 'classic' : 'modern';
          app.input.scheme = s.controls;
          break;
        case 1: s.halfIdx = wrap(s.halfIdx, HALF_OPTIONS.length); break;
        case 2: s.level = wrap(s.level, LEVELS.length); break;
        case 3: s.hints = !s.hints; break;
        case 4:
          s.commentary = !s.commentary;
          commentary.setEnabled(s.commentary);
          if (s.commentary) commentary.say('Commentary on. Testing, testing, one, two.', 2);
          break;
        case 5: app.toggleMusic(); break;
        case 6: app.toggleMute(); break;
      }
      app.save();
    }
    if (m.up || m.down || change) sound.blip();
    if (m.back || (m.confirm && this.sel === n - 1)) {
      sound.select();
      app.save();
      app.go(new TitleScene(app));
    }
  }

  render(g: CanvasRenderingContext2D): void {
    drawBackdrop(g, this.app);
    drawText(g, 'OPTIONS', VIEW_W / 2, 12, YELLOW, 2, 'center');
    this.rows().forEach(([label, value], i) => {
      const y = 40 + i * 18;
      const active = i === this.sel;
      if (active) {
        g.fillStyle = 'rgba(255,228,90,0.12)';
        g.fillRect(24, y - 6, VIEW_W - 48, 17);
      }
      if (!value) {
        drawText(g, label, VIEW_W / 2, y, active ? YELLOW : '#ffffff', 1, 'center');
        return;
      }
      drawText(g, label, 40, y, active ? YELLOW : GREY);
      drawText(g, `< ${value} >`, 216, y, active ? YELLOW : '#ffffff', 1, 'center');
    });
    const desc = this.app.settings.controls === 'modern'
      ? 'MODERN: PASS, SHOOT, LOB, THROUGH BALL AND SPRINT BUTTONS'
      : 'CLASSIC: ONE KICK BUTTON AND ONE SWITCH BUTTON';
    drawText(g, desc, VIEW_W / 2, 186, GREY, 1, 'center');
    drawText(g, 'UP/DOWN: CHOOSE   LEFT/RIGHT OR KICK: CHANGE', VIEW_W / 2, 200, '#ffffff', 1, 'center');
  }
}
