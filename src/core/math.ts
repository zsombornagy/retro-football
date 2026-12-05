export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const dist = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(ax - bx, ay - by);

export const rand = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);

export const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

export const sign = (v: number): number => (v < 0 ? -1 : 1);

/** Unit vector in the direction of (x, y), or (0, 0) for a zero vector. */
export function norm(x: number, y: number): [number, number] {
  const l = Math.hypot(x, y);
  return l > 1e-6 ? [x / l, y / l] : [0, 0];
}
