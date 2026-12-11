import { makeCanvas, scaleColor } from '../../engine/canvas';
import type { Kit } from '../../data/teams';
import type { Look } from '../sim/player';

/**
 * Player sprites are drawn pixel by pixel into small canvases once, given a
 * dark outline, and cached. Drawing a cached sprite is a single drawImage call,
 * which keeps the game fast on older laptops.
 */

export type Facing = 'front' | 'back' | 'left' | 'right';
export type Pose = 'run' | 'cheer' | 'hold' | 'slide' | 'dive' | 'lunge';

export interface Sprite {
  c: HTMLCanvasElement;
}

const W = 22;
const H = 24;
/** Where the feet are inside the sprite canvas. */
export const SPRITE_OX = 11;
export const SPRITE_OY = 19;
const OUTLINE: [number, number, number] = [16, 22, 30];
const GLOVES = '#f4f4f4';

const cache = new Map<string, Sprite>();

interface Colors {
  shirt: string;
  shirt2: string;
  pattern: Kit['pattern'];
  shorts: string;
  socks: string;
  skin: string;
  hair: string;
  hands: string;
}

function colorsFor(kit: Kit, { skin, hair }: Look, keeper: boolean): Colors {
  if (keeper) {
    return { shirt: kit.gk, shirt2: kit.gk, pattern: 'plain', shorts: '#202020', socks: kit.gk, skin, hair, hands: GLOVES };
  }
  return { shirt: kit.shirt, shirt2: kit.shirt2, pattern: kit.pattern, shorts: kit.shorts, socks: kit.socks, skin, hair, hands: skin };
}

export function getSprite(kit: Kit, look: Look, keeper: boolean, facing: Facing, pose: Pose, frame: number): Sprite {
  const key = `${kit.shirt}${kit.shirt2}${kit.pattern}${kit.shorts}${kit.socks}${kit.gk}|${look.skin}${look.hair}|${keeper ? 1 : 0}${facing}${pose}${frame}`;
  let s = cache.get(key);
  if (!s) {
    if (cache.size > 4000) cache.clear();
    s = build(colorsFor(kit, look, keeper), facing, pose, frame);
    cache.set(key, s);
  }
  return s;
}

function build(col: Colors, facing: Facing, pose: Pose, frame: number): Sprite {
  const [c, g] = makeCanvas(W, H, { willReadFrequently: true });
  const px = (color: string, x: number, y: number, w = 1, h = 1) => {
    g.fillStyle = color;
    g.fillRect(SPRITE_OX + x, SPRITE_OY + y, w, h);
  };
  if (pose === 'slide' || pose === 'dive') drawLying(px, col, facing, pose === 'dive');
  else if (facing === 'left' || facing === 'right') drawSide(px, col, facing === 'right' ? 1 : -1, pose, frame);
  else drawFrontBack(px, col, facing === 'back', pose, frame);
  outline(g);
  return { c };
}

type Px = (color: string, x: number, y: number, w?: number, h?: number) => void;

function shirtPattern(px: Px, col: Colors, x0: number, y0: number, w: number): void {
  px(col.shirt, x0, y0, w, 4);
  switch (col.pattern) {
    case 'stripes':
      for (let x = x0 + 1; x < x0 + w; x += 2) px(col.shirt2, x, y0, 1, 4);
      break;
    case 'hoops':
      px(col.shirt2, x0, y0 + 1, w, 1);
      px(col.shirt2, x0, y0 + 3, w, 1);
      break;
    case 'halves':
      px(col.shirt2, x0 + Math.ceil(w / 2), y0, Math.floor(w / 2), 4);
      break;
    case 'sash':
      for (let i = 0; i < 4; i++) px(col.shirt2, x0 + Math.min(i, w - 1), y0 + i, 1, 1);
      break;
    default:
      break;
  }
}

/** Facing the camera (front) or away from it (back). Feet at (0, 0). */
function drawFrontBack(px: Px, col: Colors, back: boolean, pose: Pose, frame: number): void {
  if (pose === 'lunge') {
    // Crouched, legs wide, one foot stretched out to the side to block.
    px(col.socks, -5, -3, 3, 2);
    px(col.skin, -6, -3, 1, 1);
    px(col.socks, 2, -3, 2, 3);
    px(col.shorts, -2, -5, 5, 2);
    shirtPattern(px, col, -2, -9, 5);
    px(col.shirt, -3, -9, 1, 2);
    px(col.shirt, 3, -9, 1, 2);
    px(col.hands, -4, -8, 1, 1);
    px(col.hands, 4, -8, 1, 1);
    px(back ? col.hair : col.skin, -1, -12, 3, 3);
    px(col.hair, -1, -13, 3, 1);
    if (back) px(col.hair, -1, -12, 3, 2);
    return;
  }
  const lUp = frame === 1 ? 1 : 0;
  const rUp = frame === 3 ? 1 : 0;
  const jump = pose === 'cheer' && frame % 2 === 1 ? -2 : 0;
  const y = (v: number) => v + jump;
  // Legs
  px(col.skin, -2, y(-4 - lUp), 2, 1);
  px(col.skin, 1, y(-4 - rUp), 2, 1);
  px(col.socks, -2, y(-3 - lUp), 2, 3);
  px(col.socks, 1, y(-3 - rUp), 2, 3);
  px(col.shorts, -2, y(-6), 5, 2);
  shirtPattern(px, col, -2, y(-10), 5);
  // Arms
  if (pose === 'cheer' || pose === 'hold') {
    px(col.shirt, -3, y(-11), 1, 2);
    px(col.shirt, 3, y(-11), 1, 2);
    px(col.hands, -3, y(-12), 1, 1);
    px(col.hands, 3, y(-12), 1, 1);
  } else {
    const a = frame === 1 ? -1 : frame === 3 ? 1 : 0;
    px(col.shirt, -3, y(-10 + a), 1, 2);
    px(col.shirt, 3, y(-10 - a), 1, 2);
    px(col.hands, -3, y(-8 + a), 1, 1);
    px(col.hands, 3, y(-8 - a), 1, 1);
  }
  // Head
  px(back ? col.hair : col.skin, -1, y(-13), 3, 3);
  px(col.hair, -1, y(-14), 3, 1);
  if (back) px(col.hair, -1, y(-13), 3, 2);
}

/** Side view, s = 1 facing right, -1 facing left. Legs scissor when running. */
function drawSide(px: Px, col: Colors, s: number, pose: Pose, frame: number): void {
  const X = (x: number, w = 1) => (s > 0 ? x : -x - w + 1);
  const p: Px = (color, x, y, w = 1, h = 1) => px(color, X(x, w), y, w, h);
  if (pose === 'lunge') {
    // Low, leaning in, front leg stretched out along the ground, back leg bent behind.
    p(shade(col.socks), -4, -3, 3, 2);
    p(col.skin, -1, -3, 1, 1);
    p(col.shorts, -2, -5, 4, 2);
    p(col.socks, 2, -2, 4, 2);
    p(col.skin, 6, -2, 1, 1);
    shirtPattern((c, x, y, w, h) => p(c, x, y, w, h), col, -1, -9, 4);
    p(shade(col.shirt), -2, -8, 1, 2);
    p(col.hands, -3, -7, 1, 1);
    p(col.skin, 0, -12, 3, 3);
    p(col.skin, 3, -11, 1, 1);
    p(col.hair, 0, -13, 3, 1);
    p(col.hair, -1, -13, 1, 3);
    return;
  }
  // Legs: standing together, or scissoring forward and back when running.
  const stride = [0, 1, 0, -1][frame] ?? 0;
  const near = stride === 0 ? -1 : stride > 0 ? 1 : -2; // nearer leg (full colour)
  const far = stride === 0 ? 0 : stride > 0 ? -2 : 1; // far leg (shaded)
  for (const [lx, tone] of [[far, shade(col.socks)], [near, col.socks]] as const) {
    p(col.skin, lx, -4, 2, 1);
    p(tone, lx, -3, 2, 3);
  }
  p(col.shorts, -2, -6, 4, 2);
  shirtPattern((c, x, y, w, h) => p(c, x, y, w, h), col, -2, -10, 4);
  if (pose === 'cheer' || pose === 'hold') {
    p(col.shirt, 0, -11, 1, 2);
    p(col.hands, 0, -12, 1, 1);
  } else {
    // Near arm swings opposite to the near leg.
    const a = -stride;
    p(shade(col.shirt), a, -9, 1, 2);
    p(col.hands, a, -7, 1, 1);
  }
  // Head: hair on top and at the back, nose pixel at the front.
  p(col.skin, -1, -13, 3, 3);
  p(col.skin, 2, -12, 1, 1);
  p(col.hair, -1, -14, 3, 1);
  p(col.hair, -2, -14, 1, 3);
  p(col.hair, -1, -13, 1, 1);
}

/** Sliding or diving body, stretched along the direction of travel. */
function drawLying(px: Px, col: Colors, facing: Facing, dive: boolean): void {
  if (facing === 'left' || facing === 'right') {
    const s = facing === 'right' ? 1 : -1;
    const r = (color: string, x: number, y: number, w: number, h: number) => px(color, s > 0 ? x : -x - w + 1, y, w, h);
    r(col.hair, -7, -4, 2, 3);
    r(col.skin, -5, -4, 1, 3);
    shirtPattern((c, x, y, w, h) => r(c, x, y, w ?? 1, h ?? 1), col, -4, -5, 4);
    r(col.shorts, 0, -4, 2, 3);
    if (dive) {
      // Arms stretched out ahead, legs trailing.
      r(col.shirt, -9, -4, 2, 1);
      r(col.hands, -10, -4, 1, 2);
      r(col.socks, 2, -4, 3, 1);
      r(col.socks, 2, -2, 3, 1);
    } else {
      r(col.socks, 2, -3, 4, 1);
      r(col.socks, 2, -1, 3, 1);
      r(col.hands, -5, -1, 1, 1);
    }
  } else {
    const s = facing === 'front' ? 1 : -1;
    const r = (color: string, x: number, y: number, w: number, h: number) => px(color, x, s > 0 ? y : -10 - y - h, w, h);
    r(col.hair, -1, -11, 3, 2);
    shirtPattern((c, x, y, w, h) => r(c, x, y, w ?? 1, h ?? 1), col, -2, -9, 5);
    r(col.shorts, -2, -5, 5, 2);
    r(col.socks, -2, -3, 2, 4);
    r(col.socks, 1, -3, 2, 3);
  }
}

/** A slightly darker version of a colour, for the far-side limbs. */
const shade = (hex: string): string => scaleColor(hex, 0.75);

/** Adds a 1px dark outline around every opaque pixel. */
function outline(g: CanvasRenderingContext2D): void {
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  const out = new Uint8ClampedArray(d);
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3] > 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (d[i + 3] > 0) continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) {
        out[i] = OUTLINE[0];
        out[i + 1] = OUTLINE[1];
        out[i + 2] = OUTLINE[2];
        out[i + 3] = 235;
      }
    }
  }
  g.putImageData(new ImageData(out, W, H), 0, 0);
}

/** Builds every sprite a player can need up front, so nothing is drawn for the first time mid-match. */
export function warmSprites(kit: Kit, look: Look, keeper: boolean): void {
  const facings: Facing[] = ['front', 'back', 'left', 'right'];
  for (const f of facings) {
    for (let fr = 0; fr < 4; fr++) {
      getSprite(kit, look, keeper, f, 'run', fr);
      getSprite(kit, look, keeper, f, 'cheer', fr);
    }
    getSprite(kit, look, keeper, f, 'hold', 0);
    getSprite(kit, look, keeper, f, 'lunge', 0);
    getSprite(kit, look, keeper, f, 'slide', 0);
    getSprite(kit, look, keeper, f, 'dive', 0);
  }
}

export function facingOf(fx: number, fy: number): Facing {
  if (Math.abs(fx) > Math.abs(fy) * 1.2) return fx > 0 ? 'right' : 'left';
  return fy < 0 ? 'back' : 'front';
}

/** Soft oval shadow under a player's feet. */
export function drawShadow(g: CanvasRenderingContext2D, sx: number, sy: number, w = 7): void {
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.fillRect(sx - (w >> 1) + 1, sy - 1, w - 2, 1);
  g.fillRect(sx - (w >> 1), sy, w, 1);
}

export function drawSprite(g: CanvasRenderingContext2D, s: Sprite, sx: number, sy: number): void {
  g.drawImage(s.c, sx - SPRITE_OX, sy - SPRITE_OY);
}
