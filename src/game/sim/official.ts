import { clamp, dist } from '../../engine/math';
import { BASE_SPEED, CX, CY, PITCH_H, PITCH_W } from '../config';
import type { Match } from './match';
import type { Look } from './player';

export type CardColor = 'yellow' | 'red';

/**
 * The referee, as a person on the pitch. He follows play on a diagonal,
 * staying out of the way, runs over to fouls and holds up cards. The rules
 * themselves are in referee.ts; this is only where he stands.
 */
export class Official {
  x = CX + 50;
  y = CY - 40;
  vx = 0;
  vy = 0;
  fx = 0;
  fy = 1;
  /** Running animation phase. */
  anim = 0;
  /** A card to show: held up for cardT seconds once he has reached the spot (or waited cardWait). */
  card: CardColor | null = null;
  cardT = 0;
  cardWait = 0;
  /** Where he is going instead of following play (a foul), and for how long. */
  spot: [number, number] | null = null;
  spotT = 0;
  readonly look: Look = { skin: '#e0ac69', hair: '#2b1d0e' };

  /** Runs to the scene of a foul, holding up a card if there is one. */
  showCard(x: number, y: number, card: CardColor | null): void {
    this.spot = [x, y];
    this.spotT = 5;
    if (card) {
      this.card = card;
      this.cardT = 2.4;
      this.cardWait = 4.5;
    }
  }

  /** Holding the card up right now (he shows it once he gets there). */
  get showing(): boolean {
    return !!this.card && (this.cardWait <= 0 || (!!this.spot && dist(this.x, this.y, this.spot[0] + 14, this.spot[1] - 6) < 24));
  }
}

/** Keeps this far from the ball: close enough to see, not in the way. */
const DISTANCE = 48;

export function updateOfficial(m: Match, dt: number): void {
  const o = m.official;
  const b = m.ball;
  o.cardWait -= dt;
  if (o.showing) o.cardT -= dt;
  if (o.cardT <= 0) o.card = null;
  // Stay at the scene until the card has been shown.
  o.spotT -= o.card ? 0 : dt;
  if (o.spotT <= 0) o.spot = null;

  let tx: number;
  let ty: number;
  if (o.spot) {
    // Beside the foul, a step away from the players.
    [tx, ty] = [o.spot[0] + 14, o.spot[1] - 6];
  } else if (m.phase === 'goal' || m.phase === 'break') {
    [tx, ty] = [CX + 30, CY];
  } else {
    // On the diagonal: towards the middle of the pitch from the ball.
    tx = b.x + (b.x < CX ? 1 : -1) * DISTANCE * 0.7;
    ty = b.y + (b.y < CY ? 1 : -1) * DISTANCE * 0.7;
  }
  tx = clamp(tx, 12, PITCH_W - 12);
  ty = clamp(ty, 12, PITCH_H - 12);

  const d = dist(o.x, o.y, tx, ty);
  const speed = Math.min(BASE_SPEED * (o.spot ? 1.45 : 0.9), d * 3);
  const dvx = d > 3 ? ((tx - o.x) / d) * speed : 0;
  const dvy = d > 3 ? ((ty - o.y) / d) * speed : 0;
  const k = Math.min(1, 6 * dt);
  o.vx += (dvx - o.vx) * k;
  o.vy += (dvy - o.vy) * k;
  o.x += o.vx * dt;
  o.y += o.vy * dt;

  // Step round anyone in the way.
  for (const p of m.players) {
    const dx = o.x - p.x;
    const dy = o.y - p.y;
    const pd = Math.hypot(dx, dy);
    if (pd < 9 && pd > 0.01) {
      o.x += (dx / pd) * (9 - pd) * 0.5;
      o.y += (dy / pd) * (9 - pd) * 0.5;
    }
  }

  const sp = Math.hypot(o.vx, o.vy);
  if (sp > 12) {
    o.fx = o.vx / sp;
    o.fy = o.vy / sp;
  } else {
    const bd = dist(o.x, o.y, b.x, b.y) || 1;
    o.fx = (b.x - o.x) / bd;
    o.fy = (b.y - o.y) / bd;
  }
  o.anim += dt * (sp / 55);
}
