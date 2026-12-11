/**
 * A tiny 3x5 bitmap font. Each glyph is five rows; each row is a 3-bit mask
 * (4 = left pixel, 2 = middle, 1 = right).
 */
const GLYPHS: Record<string, readonly number[]> = {
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6],
  E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4], G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5],
  I: [7, 2, 2, 2, 7], J: [1, 1, 1, 5, 2], K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7],
  M: [5, 7, 7, 5, 5], N: [6, 5, 5, 5, 5], O: [2, 5, 5, 5, 2], P: [6, 5, 6, 4, 4],
  Q: [2, 5, 5, 6, 3], R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2],
  U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5],
  Y: [5, 5, 2, 2, 2], Z: [7, 1, 2, 4, 7],
  '0': [7, 5, 5, 5, 7], '1': [2, 6, 2, 2, 7], '2': [6, 1, 2, 4, 7], '3': [6, 1, 2, 1, 6],
  '4': [5, 5, 7, 1, 1], '5': [7, 4, 6, 1, 6], '6': [3, 4, 7, 5, 7], '7': [7, 1, 2, 2, 2],
  '8': [7, 5, 7, 5, 7], '9': [7, 5, 7, 1, 6],
  ' ': [0, 0, 0, 0, 0], '-': [0, 0, 7, 0, 0], ':': [0, 2, 0, 2, 0], '.': [0, 0, 0, 0, 2],
  '!': [2, 2, 2, 0, 2], '?': [6, 1, 2, 0, 2], "'": [2, 2, 0, 0, 0], '/': [1, 1, 2, 4, 4],
  '<': [1, 2, 4, 2, 1], '>': [4, 2, 1, 2, 4], '+': [0, 2, 7, 2, 0], ',': [0, 0, 0, 2, 4],
  '(': [1, 2, 2, 2, 1], ')': [4, 2, 2, 2, 4], '*': [5, 2, 7, 2, 5], '=': [0, 7, 0, 7, 0],
  '%': [5, 1, 2, 4, 5],
};

export const CHAR_W = 4;
export const CHAR_H = 5;

export type Align = 'left' | 'center' | 'right';

export function textWidth(s: string, scale = 1): number {
  return Math.max(0, s.length * CHAR_W * scale - scale);
}

function drawRaw(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, color: string, scale: number): void {
  ctx.fillStyle = color;
  for (let i = 0; i < s.length; i++) {
    const g = GLYPHS[s[i]] ?? GLYPHS['?'];
    const gx = x + i * CHAR_W * scale;
    for (let row = 0; row < 5; row++) {
      const bits = g[row];
      if (!bits) continue;
      for (let col = 0; col < 3; col++) {
        if (bits & (4 >> col)) ctx.fillRect(gx + col * scale, y + row * scale, scale, scale);
      }
    }
  }
}

export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  scale = 1,
  align: Align = 'left',
  shadow: string | null = '#000000',
): void {
  const s = text.toUpperCase();
  const w = textWidth(s, scale);
  const sx = Math.round(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x);
  const sy = Math.round(y);
  if (shadow) drawRaw(ctx, s, sx + scale, sy + scale, shadow, scale);
  drawRaw(ctx, s, sx, sy, color, scale);
}

/** Text with a solid outline all round, for big banners and logos. */
export function drawTextOutlined(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  outline: string,
  scale = 1,
  align: Align = 'left',
  drop: string | null = null,
): void {
  const s = text.toUpperCase();
  const w = textWidth(s, scale);
  const sx = Math.round(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x);
  const sy = Math.round(y);
  const o = Math.max(1, Math.floor(scale / 2));
  if (drop) drawRaw(ctx, s, sx + o * 2, sy + o * 2, drop, scale);
  for (const [dx, dy] of [[-o, 0], [o, 0], [0, -o], [0, o], [-o, -o], [o, o], [-o, o], [o, -o]]) {
    drawRaw(ctx, s, sx + dx, sy + dy, outline, scale);
  }
  drawRaw(ctx, s, sx, sy, color, scale);
}
