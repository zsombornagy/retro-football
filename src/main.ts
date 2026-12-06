import { App } from './app';
import { sound } from './core/audio';
import { STEP, VIEW_H, VIEW_W } from './core/constants';
import { Input } from './core/input';

const canvas = document.getElementById('game') as HTMLCanvasElement;
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const g = canvas.getContext('2d', { alpha: false })!;
g.imageSmoothingEnabled = false;

/** Scale the low-res canvas up by the largest whole number that fits, for crisp pixels. */
function resize(): void {
  const fit = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  const scale = fit >= 1 ? Math.floor(fit) : fit;
  canvas.style.width = `${VIEW_W * scale}px`;
  canvas.style.height = `${VIEW_H * scale}px`;
}
window.addEventListener('resize', resize);
resize();

// Browsers only start audio after a user gesture.
// Different browsers accept different events as permission, so listen to several.
const unlock = () => sound.unlock();
for (const ev of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'click', 'touchend']) window.addEventListener(ev, unlock);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) sound.resume();
});

const input = new Input(window);
const app = new App(g, input);

// Handy for poking at the game from the browser console during development.
if (import.meta.env.DEV) (window as unknown as { app: App }).app = app;

// Fixed-step simulation, rendered once per animation frame.
let last = performance.now();
let acc = 0;
let resumeT = 0;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  while (acc >= STEP) {
    input.poll(STEP);
    if (input.list().some((d) => d.kind === 'gamepad' && (d.aPressed || d.startPressed))) sound.unlock();
    app.update(STEP);
    acc -= STEP;
  }
  app.render(dt);
  // If the browser paused audio (Safari does when speech plays), start it again.
  resumeT -= dt;
  if (resumeT <= 0) {
    resumeT = 0.5;
    sound.resume();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
