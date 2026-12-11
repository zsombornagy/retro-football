import { drawText } from '../../engine/font';
import type { Scene } from '../../engine/scene';
import { commentary } from '../../game/audio/commentary/commentator';
import { sfx } from '../../game/audio/sfx';
import { music } from '../../game/audio/tunes';
import { VIEW_W } from '../../game/config';
import { CPU_LEVELS } from '../../game/sim/tuning';
import type { App } from '../app';
import { HALF_OPTIONS } from '../settings';
import { GREY, YELLOW, drawBackdrop } from '../ui';
import { TitleScene } from './title';

const onOff = (v: boolean) => (v ? 'ON' : 'OFF');

/** One row of the options screen: its label, current value, and how to change it. */
interface Option {
  label: string;
  value(): string;
  /** d is -1 or +1. */
  change(d: number): void;
}

export class OptionsScene implements Scene {
  private sel = 0;
  private readonly options: Option[];

  constructor(private app: App) {
    music.play('menu');
    const s = app.settings;
    const cycle = (v: number, n: number, d: number) => (v + d + n) % n;
    this.options = [
      {
        label: 'CONTROLS',
        value: () => app.scheme.name,
        change: () => {
          s.controls = s.controls === 'modern' ? 'classic' : 'modern';
          app.applyControls();
        },
      },
      { label: 'HALF LENGTH', value: () => `${HALF_OPTIONS[s.halfIdx] / 60} MIN`, change: (d) => (s.halfIdx = cycle(s.halfIdx, HALF_OPTIONS.length, d)) },
      { label: 'CPU LEVEL', value: () => CPU_LEVELS[s.level].name, change: (d) => (s.level = cycle(s.level, CPU_LEVELS.length, d)) },
      { label: 'BUTTON HINTS', value: () => onOff(s.hints), change: () => (s.hints = !s.hints) },
      {
        label: 'COMMENTARY',
        value: () => (commentary.available ? onOff(s.commentary) : 'NOT IN THIS BROWSER'),
        change: () => {
          s.commentary = !s.commentary;
          commentary.setEnabled(s.commentary);
          if (s.commentary) commentary.test();
        },
      },
      { label: 'SUBTITLES', value: () => onOff(s.subtitles), change: () => (s.subtitles = !s.subtitles) },
      { label: 'MUSIC', value: () => onOff(s.music), change: () => app.toggleMusic() },
      { label: 'SOUND', value: () => onOff(!s.muted), change: () => app.toggleMute() },
    ];
  }

  update(): void {
    const app = this.app;
    const m = app.input.menu;
    const n = this.options.length + 1; // + BACK
    if (m.up) this.sel = (this.sel + n - 1) % n;
    if (m.down) this.sel = (this.sel + 1) % n;
    const onBack = this.sel === n - 1;
    const delta = (m.right ? 1 : 0) - (m.left ? 1 : 0);
    const change = !onBack && (delta || m.confirm);
    if (change) {
      this.options[this.sel].change(delta || 1);
      app.save();
    }
    if (m.up || m.down || change) sfx.blip();
    if (m.back || (m.confirm && onBack)) {
      sfx.select();
      app.save();
      app.go(new TitleScene(app));
    }
  }

  render(g: CanvasRenderingContext2D): void {
    drawBackdrop(g, this.app);
    drawText(g, 'OPTIONS', VIEW_W / 2, 12, YELLOW, 2, 'center');
    const rows = [...this.options.map((o) => [o.label, o.value()]), ['BACK', '']];
    rows.forEach(([label, value], i) => {
      const y = 38 + i * 17;
      const active = i === this.sel;
      if (active) {
        g.fillStyle = 'rgba(255,228,90,0.12)';
        g.fillRect(24, y - 6, VIEW_W - 48, 16);
      }
      if (!value) {
        drawText(g, label, VIEW_W / 2, y, active ? YELLOW : '#ffffff', 1, 'center');
        return;
      }
      drawText(g, label, 40, y, active ? YELLOW : GREY);
      drawText(g, `< ${value} >`, 216, y, active ? YELLOW : '#ffffff', 1, 'center');
    });
    drawText(g, this.app.scheme.description, VIEW_W / 2, 196, GREY, 1, 'center');
    drawText(g, 'UP/DOWN: CHOOSE   LEFT/RIGHT OR KICK: CHANGE', VIEW_W / 2, 208, '#ffffff', 1, 'center');
    const voices = commentary.voices;
    if (voices && this.app.settings.commentary) drawText(g, `COMMENTARY VOICES: ${voices}`, VIEW_W / 2, 222, GREY, 1, 'center');
  }
}
