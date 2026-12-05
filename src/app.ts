import { sound } from './core/audio';
import type { Input } from './core/input';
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
  sides: Record<string, Side>;
}

/** Real seconds per half. */
export const HALF_OPTIONS = [60, 120, 180, 300];

const STORAGE_KEY = 'pixel-pitch-settings';

function loadSettings(): Settings {
  const defaults: Settings = { home: 0, away: 1, halfIdx: 1, level: 1, muted: false, sides: { kb1: -1 } };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const s = { ...defaults, ...(JSON.parse(raw) as Partial<Settings>) };
    s.home = Math.min(Math.max(0, s.home | 0), TEAMS.length - 1);
    s.away = Math.min(Math.max(0, s.away | 0), TEAMS.length - 1);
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

  constructor(
    readonly g: CanvasRenderingContext2D,
    readonly input: Input,
  ) {
    this.settings = loadSettings();
    sound.setMuted(this.settings.muted);
    this.scene = new TitleScene(this);
  }

  go(scene: Scene): void {
    this.scene = scene;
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
    this.save();
  }

  update(dt: number): void {
    this.t += dt;
    if (this.input.keyPressed('KeyM')) this.toggleMute();
    this.scene.update(dt);
  }

  render(dt: number): void {
    this.scene.render(this.g, dt);
  }
}
