/** A screen of the game: title, menus, the match. */
export interface Scene {
  update(dt: number): void;
  render(g: CanvasRenderingContext2D, dt: number): void;
}

const FADE_OUT = 0.18;
const FADE_IN = 0.25;

/** Runs the current scene and switches scenes with a quick fade through a colour. */
export class SceneDirector {
  private next: Scene | null = null;
  /** 0 = clear, 1 = fully faded. */
  private fade = 0;

  constructor(
    public scene: Scene,
    private readonly fadeColor = '8,10,28',
  ) {}

  go(scene: Scene): void {
    this.next = scene;
  }

  update(dt: number): void {
    if (this.next) {
      // Fading out: hold the old scene still, then swap.
      this.fade = Math.min(1, this.fade + dt / FADE_OUT);
      if (this.fade >= 1) {
        this.scene = this.next;
        this.next = null;
      }
      return;
    }
    this.fade = Math.max(0, this.fade - dt / FADE_IN);
    this.scene.update(dt);
  }

  render(g: CanvasRenderingContext2D, dt: number): void {
    this.scene.render(g, this.next ? 0 : dt);
    if (this.fade > 0) {
      g.fillStyle = `rgba(${this.fadeColor},${this.fade})`;
      g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    }
  }
}
