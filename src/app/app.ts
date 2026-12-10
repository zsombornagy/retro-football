import { audio } from '../engine/audio';
import type { Device, Input } from '../engine/input';
import { SceneDirector, type Scene } from '../engine/scene';
import { commentary } from '../game/audio/commentary/commentator';
import { music } from '../game/audio/tunes';
import { SCHEMES, type ControlScheme } from '../game/control/schemes';
import { MatchRenderer } from '../game/render/match-renderer';
import { TitleScene } from './scenes/title';
import { loadSettings, saveSettings, type Settings, type Side } from './settings';

/**
 * The application: settings, input, the shared renderer and the scene being
 * shown. Scenes get the App and use it to read input, change settings and
 * move to the next scene.
 */
export class App {
  readonly settings: Settings;
  readonly renderer = new MatchRenderer();
  readonly director: SceneDirector;
  /** Seconds since start, for menu animations. */
  t = 0;

  constructor(
    readonly g: CanvasRenderingContext2D,
    readonly input: Input,
  ) {
    this.settings = loadSettings();
    audio.setMuted(this.settings.muted);
    music.setEnabled(this.settings.music);
    commentary.setMuted(this.settings.muted);
    commentary.setEnabled(this.settings.commentary);
    this.applyControls();
    this.renderer.label = (d, b) => input.label(d, b);
    this.director = new SceneDirector(new TitleScene(this));
  }

  get scheme(): ControlScheme {
    return SCHEMES[this.settings.controls];
  }

  /** Switch scenes with a quick fade through black. */
  go(scene: Scene): void {
    this.director.go(scene);
  }

  save(): void {
    saveSettings(this.settings);
  }

  /** The keyboard keys depend on the control scheme. */
  applyControls(): void {
    this.input.keyboardSets = this.scheme.keyboard;
  }

  toggleMute(): void {
    this.settings.muted = !this.settings.muted;
    audio.setMuted(this.settings.muted);
    commentary.setMuted(this.settings.muted);
    this.save();
  }

  toggleMusic(): void {
    this.settings.music = !this.settings.music;
    music.setEnabled(this.settings.music);
    this.save();
  }

  // ---------------------------------------------------------------- who's playing

  sideOf(d: Device): Side {
    return this.settings.sides[d.id] ?? 0;
  }

  /** Devices taking part, in the order they are listed (P1, P2...). */
  playing(): Device[] {
    return this.input.list().filter((d) => this.sideOf(d) !== 0);
  }

  update(dt: number): void {
    this.t += dt;
    if (this.input.keyPressed('KeyM')) this.toggleMute();
    this.director.update(dt);
  }

  render(dt: number): void {
    this.director.render(this.g, dt);
  }
}
