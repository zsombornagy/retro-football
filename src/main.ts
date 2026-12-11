import { commentary } from './game/audio/commentary/commentator';
import { App } from './app/app';
import { audio } from './engine/audio';
import { Input } from './engine/input';
import { startLoop } from './engine/loop';
import { STEP, VIEW_H, VIEW_W } from './game/config';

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
const unlock = () => audio.unlock();
for (const ev of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'click', 'touchend']) window.addEventListener(ev, unlock);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) audio.resume();
});

const input = new Input(window);
const app = new App(g, input);

// Handy for poking at the game from the browser console during development.
if (import.meta.env.DEV) {
  (window as unknown as { app: App }).app = app;
  // Every commentary decision (said, cut, dropped, skipped and why) at the console's "Verbose" level.
  commentary.debug = true;
}

let resumeT = 0;
startLoop(STEP, {
  update(step) {
    input.poll(step);
    // A gamepad button counts as a user gesture for audio in some browsers.
    if (input.list().some((d) => d.kind === 'gamepad' && (d.pressed.a || d.pressed.start))) audio.unlock();
    app.update(step);
  },
  render(dt) {
    app.render(dt);
    // If the browser paused audio (Safari does when speech plays), start it again.
    resumeT -= dt;
    if (resumeT <= 0) {
      resumeT = 0.5;
      audio.resume();
    }
  },
});
