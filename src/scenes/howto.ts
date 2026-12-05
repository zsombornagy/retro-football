import type { App, Scene } from '../app';
import { sound } from '../core/audio';
import { music } from '../core/music';
import { VIEW_W } from '../core/constants';
import { drawText } from '../core/font';
import { TitleScene } from './title';
import { GREY, YELLOW, drawBackdrop } from './ui';

const TABLE: string[][] = [
  ['', 'KEYS WASD', 'KEYS ARROWS', 'GAMEPAD'],
  ['MOVE', 'W A S D', 'ARROWS', 'STICK/D-PAD'],
  ['KICK', 'SPACE / F', 'ENTER / L', 'A'],
  ['SWITCH/LOB', 'SHIFT / G', 'R-SHIFT / K', 'B'],
  ['PAUSE', 'ESC', 'ESC', 'START'],
];

const TIPS: Array<[string, string]> = [
  ['WITH THE BALL', ''],
  ['', 'TAP KICK: PASS TO THE TEAMMATE YOU FACE'],
  ['', 'HOLD KICK: SHOOT. HOLD LONGER TO HIT IT HARDER'],
  ['', 'SWITCH/LOB: CHIP IT, OR CROSS FROM THE WING'],
  ['AFTERTOUCH', ''],
  ['', 'RIGHT AFTER A KICK, STEER SIDEWAYS TO BEND IT.'],
  ['', 'PULL BACK TO LIFT IT, PUSH FORWARD TO KEEP IT LOW'],
  ['WITHOUT THE BALL', ''],
  ['', 'KICK: SLIDING TACKLE   SWITCH: NEAREST PLAYER'],
];

export class HowToScene implements Scene {
  constructor(private app: App) {
    music.play('menu');
  }

  update(): void {
    const m = this.app.input.menu;
    if (m.confirm || m.back) {
      sound.select();
      this.app.go(new TitleScene(this.app));
    }
  }

  render(g: CanvasRenderingContext2D): void {
    drawBackdrop(g, this.app);
    drawText(g, 'HOW TO PLAY', VIEW_W / 2, 10, YELLOW, 2, 'center');
    const cols = [12, 90, 166, 246];
    TABLE.forEach((row, r) => {
      row.forEach((cell, c) => drawText(g, cell, cols[c], 34 + r * 10, r === 0 || c === 0 ? YELLOW : '#ffffff'));
    });
    TIPS.forEach(([head, text], i) => {
      const y = 96 + i * 10;
      if (head) drawText(g, head, 12, y, YELLOW);
      else drawText(g, text, 20, y, '#ffffff');
    });
    drawText(g, 'PRESS KICK TO GO BACK', VIEW_W / 2, 196, GREY, 1, 'center');
  }
}
