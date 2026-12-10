/**
 * The main loop: a fixed simulation step, rendered once per display frame.
 *
 * The simulation always advances in steps of exactly `step` seconds, however
 * fast or slow the display is, so the game plays the same on a 60 Hz laptop
 * and a 144 Hz monitor. Rendering happens once per animation frame with the
 * real elapsed time, for animations that don't affect the game.
 */
export interface LoopHooks {
  /** Called zero or more times per frame, always with the fixed step. */
  update(step: number): void;
  /** Called once per frame with the real time since the last frame. */
  render(dt: number): void;
}

/** Longest frame we try to catch up on, so a backgrounded tab doesn't fast-forward. */
const MAX_FRAME = 0.1;

export function startLoop(step: number, hooks: LoopHooks): void {
  let last = performance.now();
  let acc = 0;
  const frame = (now: number) => {
    const dt = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    acc += dt;
    while (acc >= step) {
      hooks.update(step);
      acc -= step;
    }
    hooks.render(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
