import { drawText } from '../../engine/font';
import type { Scene } from '../../engine/scene';
import { sfx } from '../../game/audio/sfx';
import { music } from '../../game/audio/tunes';
import { VIEW_W } from '../../game/config';
import type { App } from '../app';
import { GREY, YELLOW, drawBackdrop } from '../ui';
import { TitleScene } from './title';

type Table = string[][];
type Tips = Array<[string, string]>;

const MODERN_TABLE: Table = [
  ['', 'KEYS WASD', 'KEYS ARROWS', 'GAMEPAD'],
  ['MOVE', 'W A S D', 'ARROWS', 'STICK'],
  ['PASS', 'SPACE', '. OR ENTER', 'A'],
  ['SHOOT', 'E', '/', 'X'],
  ['LOB / CROSS', 'Q', ',', 'B'],
  ['THROUGH BALL', 'R', 'L', 'Y'],
  ['SWITCH / RUN', 'F', 'K', 'LB'],
  ['FINESSE', 'C', 'J', 'RB'],
  ['SPRINT', 'L-SHIFT', 'R-SHIFT', 'RT'],
];

const MODERN_TIPS: Tips = [
  ['WITH THE BALL', ''],
  ['', 'PASSES GO TO THE TEAMMATE YOU POINT AT (THE RING)'],
  ['', 'HOLD SHOOT FOR POWER. HOLD FINESSE + SHOOT TO CURL IT'],
  ['', 'SWITCH ASKS A TEAMMATE TO RUN IN BEHIND'],
  ['WITHOUT THE BALL', ''],
  ['', 'HOLD PASS: CHASE THE BALL   LOB: TACKLE   SHOOT: SLIDE'],
  ['', 'SWITCH: CHANGE PLAYER   FINESSE: TEAMMATE PRESSES TOO'],
  ['', 'GAMEPAD: FLICK THE RIGHT STICK TO PICK A PLAYER'],
];

const CLASSIC_TABLE: Table = [
  ['', 'KEYS WASD', 'KEYS ARROWS', 'GAMEPAD'],
  ['MOVE', 'W A S D', 'ARROWS', 'STICK/D-PAD'],
  ['KICK', 'SPACE', 'ENTER', 'A'],
  ['SWITCH', 'SHIFT', 'R-SHIFT', 'B'],
  ['SPRINT', '-', '-', 'RT'],
];

const CLASSIC_TIPS: Tips = [
  ['WITH THE BALL', ''],
  ['', 'TAP KICK: PASS TO THE TEAMMATE YOU ARE FACING'],
  ['', 'HOLD KICK: SHOOT. HOLD LONGER TO HIT IT HARDER'],
  ['', 'SWITCH: HIGH BALL, OR A CROSS FROM THE WING'],
  ['WITHOUT THE BALL', ''],
  ['', 'RUN INTO THE BALL TO TAKE IT'],
  ['', 'KICK: SLIDE TACKLE   SWITCH: CHANGE PLAYER'],
  ['THROW-INS AND CORNERS', ''],
  ['', 'TAP KICK: SHORT   HOLD KICK: LONG OR CROSS'],
  ['', 'SWITCH: CALL A TEAMMATE OVER FOR A SHORT ONE'],
];

export class HowToScene implements Scene {
  constructor(private app: App) {
    music.play('menu');
  }

  update(): void {
    const m = this.app.input.menu;
    if (m.confirm || m.back) {
      sfx.select();
      this.app.go(new TitleScene(this.app));
    }
  }

  render(g: CanvasRenderingContext2D): void {
    drawBackdrop(g, this.app);
    const modern = this.app.settings.controls === 'modern';
    drawText(g, 'HOW TO PLAY', VIEW_W / 2, 6, YELLOW, 2, 'center');
    drawText(g, modern ? 'MODERN CONTROLS (CHANGE IN OPTIONS)' : 'CLASSIC CONTROLS (CHANGE IN OPTIONS)', VIEW_W / 2, 22, GREY, 1, 'center');
    const table = modern ? MODERN_TABLE : CLASSIC_TABLE;
    const tips = modern ? MODERN_TIPS : CLASSIC_TIPS;
    const cols = [12, 96, 170, 248];
    table.forEach((row, r) => {
      row.forEach((cell, c) => drawText(g, cell, cols[c], 34 + r * 9, r === 0 || c === 0 ? YELLOW : '#ffffff'));
    });
    const y0 = 34 + table.length * 9 + 6;
    tips.forEach(([head, text], i) => {
      const y = y0 + i * 9;
      if (head) drawText(g, head, 12, y, YELLOW);
      else drawText(g, text, 20, y, '#ffffff');
    });
    drawText(g, 'IN A MATCH, THE BOTTOM OF THE SCREEN SHOWS YOUR BUTTONS', VIEW_W / 2, 214, GREY, 1, 'center');
    drawText(g, 'PRESS SPACE / ENTER / A TO GO BACK', VIEW_W / 2, 226, '#ffffff', 1, 'center');
  }
}
