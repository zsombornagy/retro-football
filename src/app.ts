import { sound } from './core/audio';
import { commentary } from './core/commentary';
import { music } from './core/music';
import type { Input, Scheme } from './core/input';
import { TEAMS } from './data/teams';
import { MatchRenderer } from './game/render';
import { TitleScene } from './scenes/title';

export interface Scene {
  update(dt: number): void;
  render(g: CanvasRenderingContext2D, dt: number): void;
}

/** Which side each device plays on: -1 home, 0 not playing, 1 away. */
export type Side = -1 | 0 | 1;

export interface Settings {
  home: number;
  away: number;
  halfIdx: number;
  level: number;
  muted: boolean;
  music: boolean;
  /** Button reminders at the bottom of the screen during a match. */
  hints: boolean;
  /** Spoken commentary (where the browser can speak). */
  commentary: boolean;
  /** Button layout: modern (like today's console football games) or classic (two buttons). */
  controls: Scheme;
  sides: Record<string, Side>;
}

/** Real seconds per half. */
export const HALF_OPTIONS = [60, 120, 180, 300];

const STORAGE_KEY = 'pixel-pitch-settings';

function loadSettings(): Settings {
  const defaults: Settings = { home: 0, away: 1, halfIdx: 1, level: 1, muted: false, music: true, hints: true, commentary: true, controls: 'modern', sides: { kb1: -1 } };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const s = { ...defaults, ...(JSON.parse(raw) as Partial<Settings>) };
    s.home = Math.min(Math.max(0, s.home | 0), TEAMS.length - 1);
    s.away = Math.min(Math.max(0, s.away | 0), TEAMS.length - 1);
    if (s.controls !== 'classic') s.controls = 'modern';
    return s;
  } catch {
    return defaults;
  }
}

export class App {
  scene: Scene;
  readonly settings: Settings;
  readonly renderer = new MatchRenderer();
  t = 0;
  /** Scene waiting to fade in, and the fade amount (0 = clear, 1 = black). */
  private next: Scene | null = null;
  private fade = 0;

  constructor(
    readonly g: CanvasRenderingContext2D,
    readonly input: Input,
  ) {
    this.settings = loadSettings();
    sound.setMuted(this.settings.muted);
    music.setEnabled(this.settings.music);
    commentary.setMuted(this.settings.muted);
    commentary.setEnabled(this.settings.commentary);
    input.scheme = this.settings.controls;
    this.scene = new TitleScene(this);
  }

  /** Switch scenes with a quick fade through black. */
  go(scene: Scene): void {
    this.next = scene;
  }

  save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Storage may be unavailable (private mode); settings just won't persist.
    }
  }

  toggleMute(): void {
    this.settings.muted = !this.settings.muted;
    sound.setMuted(this.settings.muted);
    commentary.setMuted(this.settings.muted);
    this.save();
  }

  toggleMusic(): void {
    this.settings.music = !this.settings.music;
    music.setEnabled(this.settings.music);
    this.save();
  }

  update(dt: number): void {
    this.t += dt;
    if (this.input.keyPressed('KeyM')) this.toggleMute();
    if (this.next) {
      // Fading out: hold the old scene still, then swap.
      this.fade = Math.min(1, this.fade + dt / 0.18);
      if (this.fade >= 1) {
        this.scene = this.next;
        this.next = null;
      }
      return;
    }
    this.fade = Math.max(0, this.fade - dt / 0.25);
    this.scene.update(dt);
  }

  render(dt: number): void {
    this.scene.render(this.g, this.next ? 0 : dt);
    if (this.fade > 0) {
      this.g.fillStyle = `rgba(8,10,28,${this.fade})`;
      this.g.fillRect(0, 0, this.g.canvas.width, this.g.canvas.height);
    }
  }
}
