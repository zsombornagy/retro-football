import { makeCanvas } from '../../engine/canvas';
import { drawText } from '../../engine/font';
import { Rng } from '../../engine/rng';
import {
  BOX_DEPTH, BOX_HALF, CENTER_R, CROSSBAR, CX, CY, GOAL_DEPTH, GOAL_HALF, MARGIN,
  PEN_SPOT, PITCH_H, PITCH_W, SIX_DEPTH, SIX_HALF, VIEW_H, VIEW_W,
} from '../config';
import { SPONSORS } from '../../data/sponsors';

/**
 * The stadium is drawn once, pixel by pixel, into big offscreen canvases the
 * size of the whole ground (pitch plus margin). Each frame then only copies the
 * part under the camera, one drawImage call, however detailed the art is.
 *
 *   ground   stands, mown grass with wear, markings, flags, advertising boards
 *   crowd    the ground plus fans, in two frames: sitting, and cheering
 *   goals    frame and net, drawn separately so players can go behind them
 *
 * A seeded random generator scatters the speckles and fans, so the stadium
 * looks the same every time.
 */

const LINE = '#eef7e6';
const GRASS_A: [number, number, number] = [78, 156, 62];
const GRASS_B: [number, number, number] = [90, 171, 71];
/** Inside this distance from the pitch it's grass; beyond it, the stands. */
const STAND = 34;

const rgb = ([r, g, b]: readonly number[], d = 0) => `rgb(${r + d},${g + d},${b + d})`;

/** Grass, markings, boards and empty stands: everything except the crowd. */
function buildGround(): HTMLCanvasElement {
  const W = PITCH_W + MARGIN * 2;
  const H = PITCH_H + MARGIN * 2;
  const [c, g] = makeCanvas(W, H);
  const rng = new Rng(11);
  const rnd = () => rng.next();
  g.translate(MARGIN, MARGIN);

  // Stands: concrete terraces with rows of seats and aisles.
  g.fillStyle = '#232838';
  g.fillRect(-MARGIN, -MARGIN, W, H);
  for (let y = -MARGIN; y < PITCH_H + MARGIN; y += 4) {
    g.fillStyle = '#2b3145';
    g.fillRect(-MARGIN, y, W, 1);
  }
  for (let x = -MARGIN; x < PITCH_W + MARGIN; x += 4) {
    g.fillStyle = '#2b3145';
    g.fillRect(x, -MARGIN, 1, MARGIN - STAND);
    g.fillRect(x, PITCH_H + STAND, 1, MARGIN - STAND);
  }

  // Grass: mowing stripes one way, a fainter checker the other, plus speckles.
  const band = 40;
  for (let y = -STAND; y < PITCH_H + STAND; y += band) {
    for (let x = -STAND; x < PITCH_W + STAND; x += band) {
      const stripe = Math.floor((y + STAND) / band) % 2 ? GRASS_A : GRASS_B;
      const check = Math.floor((x + STAND) / band) % 2 ? 3 : -2;
      g.fillStyle = rgb(stripe, check);
      g.fillRect(x, y, Math.min(band, PITCH_W + STAND - x), Math.min(band, PITCH_H + STAND - y));
    }
  }
  for (let i = 0; i < 9000; i++) {
    const x = Math.floor(rnd() * (PITCH_W + STAND * 2)) - STAND;
    const y = Math.floor(rnd() * (PITCH_H + STAND * 2)) - STAND;
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,40,0,0.12)';
    g.fillRect(x, y, 1, 1);
  }

  // Worn patches where the players stand most: goalmouths and the centre spot.
  const wear = (cx: number, cy: number, rx: number, ry: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd());
      g.fillStyle = rnd() < 0.6 ? 'rgba(140,120,70,0.35)' : 'rgba(110,95,55,0.3)';
      g.fillRect(Math.round(cx + Math.cos(a) * rx * r), Math.round(cy + Math.sin(a) * ry * r), 1, 1);
    }
  };
  wear(CX, 10, 40, 14, 500);
  wear(CX, PITCH_H - 10, 40, 14, 500);
  wear(CX, PEN_SPOT, 10, 6, 60);
  wear(CX, PITCH_H - PEN_SPOT, 10, 6, 60);
  wear(CX, CY, 12, 8, 80);

  // Markings.
  g.fillStyle = LINE;
  const rect = (x: number, y: number, w: number, h: number) => {
    g.fillRect(x, y, w, 1);
    g.fillRect(x, y + h - 1, w, 1);
    g.fillRect(x, y, 1, h);
    g.fillRect(x + w - 1, y, 1, h);
  };
  const arc = (cx: number, cy: number, r: number, keep: (x: number, y: number) => boolean) => {
    const steps = Math.ceil(r * 8);
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a) * r);
      if (keep(x, y)) g.fillRect(x, y, 1, 1);
    }
  };
  rect(0, 0, PITCH_W, PITCH_H);
  g.fillRect(0, CY, PITCH_W, 1);
  arc(CX, CY, CENTER_R, () => true);
  g.fillRect(CX - 1, CY - 1, 3, 3);
  for (const top of [true, false]) {
    rect(CX - BOX_HALF, top ? 0 : PITCH_H - BOX_DEPTH, BOX_HALF * 2, BOX_DEPTH);
    rect(CX - SIX_HALF, top ? 0 : PITCH_H - SIX_DEPTH, SIX_HALF * 2, SIX_DEPTH);
    const spotY = top ? PEN_SPOT : PITCH_H - PEN_SPOT;
    g.fillRect(CX - 1, spotY - 1, 2, 2);
    arc(CX, spotY, 58, (_x, y) => (top ? y > BOX_DEPTH : y < PITCH_H - BOX_DEPTH));
  }
  for (const [cx, cy] of [[0, 0], [PITCH_W, 0], [0, PITCH_H], [PITCH_W, PITCH_H]]) {
    arc(cx, cy, 6, (x, y) => x >= 0 && x <= PITCH_W && y >= 0 && y <= PITCH_H);
    // Corner flag: a pole with a little flag on top.
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(cx + 1, cy, 4, 1);
    g.fillStyle = '#ffffff';
    g.fillRect(cx, cy - 7, 1, 7);
    g.fillStyle = '#ffd23a';
    g.fillRect(cx + 1, cy - 7, 3, 2);
    g.fillStyle = LINE;
  }

  // Advertising boards between the grass and the stands, sold to made-up sponsors.
  const ads: Array<[string, string, string]> = SPONSORS.map((s) => [s.name, s.bg, s.fg]);
  const boards = (y: number, offset: number) => {
    for (let x = -STAND, i = offset; x < PITCH_W + STAND; x += 70, i++) {
      const [txt, bg, fg] = ads[i % ads.length];
      g.fillStyle = bg;
      g.fillRect(x, y, 70, 9);
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.fillRect(x, y, 70, 1);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.fillRect(x, y + 9, 70, 2);
      drawText(g, txt, x + 35, y + 2, fg, 1, 'center', null);
    }
  };
  boards(-STAND + 2, 0);
  boards(PITCH_H + STAND - 11, 3);
  for (let y = -STAND; y < PITCH_H + STAND; y += 60) {
    const col = ads[Math.floor(y / 60 + 3) % ads.length][1];
    g.fillStyle = col;
    g.fillRect(-STAND, y, 5, 60);
    g.fillRect(PITCH_W + STAND - 5, y, 5, 60);
  }
  return c;
}

const FAN_COLORS = ['#e04848', '#f0f0f0', '#4878e0', '#f0d048', '#48c070', '#d070d0', '#f09040', '#3a3a3a', '#6ec6ff'];
const FAN_SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];

/** The ground plus a crowd. In the "cheer" frame half the fans jump up. */
function buildWithCrowd(base: HTMLCanvasElement, cheer: boolean): HTMLCanvasElement {
  const [c, g] = makeCanvas(base.width, base.height);
  g.drawImage(base, 0, 0);
  g.translate(MARGIN, MARGIN);
  const rng = new Rng(7);
  const rnd = () => rng.next();
  for (let y = -MARGIN + 1; y < PITCH_H + MARGIN - 3; y += 4) {
    for (let x = -MARGIN + 1; x < PITCH_W + MARGIN - 2; x += 3) {
      const inside = x > -STAND - 2 && x < PITCH_W + STAND && y > -STAND - 3 && y < PITCH_H + STAND;
      const aisle = ((x + MARGIN) % 90) < 4;
      const r1 = rnd();
      const r2 = rnd();
      const r3 = rnd();
      if (inside || aisle || r1 < 0.22) continue;
      const jump = cheer && r3 < 0.5 ? -1 : 0;
      g.fillStyle = FAN_COLORS[Math.floor(r2 * FAN_COLORS.length)];
      g.fillRect(x, y + 1 + jump, 2, 2);
      g.fillStyle = FAN_SKIN[Math.floor(r3 * FAN_SKIN.length)];
      g.fillRect(x, y + jump, 2, 1);
      if (cheer && jump) {
        g.fillStyle = FAN_SKIN[Math.floor(r3 * FAN_SKIN.length)];
        g.fillRect(x + (r2 < 0.5 ? -1 : 2), y - 1, 1, 1);
      }
    }
  }
  return c;
}

/**
 * Goal frame and net. The pitch is seen from slightly south, so a goal's
 * height is drawn as an upward offset of CROSSBAR pixels.
 */
function buildGoal(top: boolean): HTMLCanvasElement {
  const w = GOAL_HALF * 2 + 6;
  const h = GOAL_DEPTH + CROSSBAR + 3;
  const [c, g] = makeCanvas(w, h);
  const x0 = 3; // local x of the left post
  const line = top ? h - 2 : CROSSBAR + 1; // local y of the goal line
  // Net: diagonal mesh, a little denser on the roof.
  for (let y = 0; y < h; y++) {
    for (let x = x0; x <= x0 + GOAL_HALF * 2; x++) {
      if ((x + y) % 3 === 0 || (x - y + 300) % 3 === 0) {
        g.fillStyle = 'rgba(255,255,255,0.42)';
        g.fillRect(x, y, 1, 1);
      }
    }
  }
  // Shade under the net and the back stanchions.
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(x0, top ? 0 : line + 1, GOAL_HALF * 2 + 1, GOAL_DEPTH);
  g.fillStyle = '#c8ccd4';
  g.fillRect(x0, top ? 0 : h - 1, 1, top ? h - CROSSBAR - 1 : 1);
  g.fillRect(x0 + GOAL_HALF * 2, top ? 0 : h - 1, 1, top ? h - CROSSBAR - 1 : 1);
  // Front frame: posts rise from the goal line, crossbar on top, with a dark edge.
  g.fillStyle = '#5a6070';
  g.fillRect(x0 - 2, line - CROSSBAR - 1, 4, CROSSBAR + 2);
  g.fillRect(x0 + GOAL_HALF * 2 - 1, line - CROSSBAR - 1, 4, CROSSBAR + 2);
  g.fillRect(x0 - 2, line - CROSSBAR - 1, GOAL_HALF * 2 + 5, 4);
  g.fillStyle = '#ffffff';
  g.fillRect(x0 - 1, line - CROSSBAR, 2, CROSSBAR + 1);
  g.fillRect(x0 + GOAL_HALF * 2, line - CROSSBAR, 2, CROSSBAR + 1);
  g.fillRect(x0 - 1, line - CROSSBAR, GOAL_HALF * 2 + 3, 2);
  return c;
}


export class Stadium {
  /** Grass, markings and boards with empty stands (kept for the docs' render-pass pictures). */
  readonly ground = buildGround();
  /** The ground with the crowd: [sitting, cheering]. */
  readonly withCrowd: [HTMLCanvasElement, HTMLCanvasElement] = [buildWithCrowd(this.ground, false), buildWithCrowd(this.ground, true)];
  readonly goalTop = buildGoal(true);
  readonly goalBottom = buildGoal(false);

  /** Copies the visible part of the stadium. (ox, oy) is the world position of the screen's top-left. */
  draw(g: CanvasRenderingContext2D, ox: number, oy: number, opts: { crowd?: boolean; cheer?: boolean } = {}): void {
    const src = opts.crowd === false ? this.ground : this.withCrowd[opts.cheer ? 1 : 0];
    g.drawImage(src, ox + MARGIN, oy + MARGIN, VIEW_W, VIEW_H, 0, 0, VIEW_W, VIEW_H);
  }
}
