/** Small vector and number helpers. Vectors are plain [x, y] tuples or {x, y} objects. */

export interface Point {
  x: number;
  y: number;
}

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const dist = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(ax - bx, ay - by);

/** -1 for negative numbers, otherwise 1 (never 0, unlike Math.sign). */
export const sign = (v: number): number => (v < 0 ? -1 : 1);

/** Unit vector in the direction of (x, y), or (0, 0) for a zero vector. */
export function norm(x: number, y: number): [number, number] {
  const l = Math.hypot(x, y);
  return l > 1e-6 ? [x / l, y / l] : [0, 0];
}

/** The item closest to (x, y), or null for an empty list. */
export function nearest<T extends Point>(list: Iterable<T>, x: number, y: number): T | null {
  let best: T | null = null;
  let bd = Infinity;
  for (const p of list) {
    const d = dist(p.x, p.y, x, y);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

/** Frame-rate independent smoothing factor: move this fraction of the way per step. */
export const approach = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
