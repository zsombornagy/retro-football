import { dist, nearest } from '../../engine/math';
import { CX, CY } from '../config';
import type { Human } from '../sim/human';
import type { Match } from '../sim/match';
import type { Player, Team } from '../sim/player';

/**
 * Who each person controls. People can switch by hand (a button, or a
 * right-stick flick towards a teammate), and the match also moves them to
 * the most useful player automatically, the way arcade football games do.
 */

/** After changing player by hand, the match leaves the choice alone for this long. */
export const MANUAL_HOLD = 1.5;

/**
 * Gives person h control of player q. If someone else had q, they swap.
 * `hold` is how long before the match may move them on automatically.
 */
export function assignHuman(h: Human, q: Player, hold = 0.35): void {
  if (h.player === q) return;
  const other = q.human;
  const old = h.player;
  if (old) old.human = null;
  if (other && other !== h) {
    other.player = old;
    if (old) old.human = other;
  }
  h.player = q;
  q.human = h;
  h.switchCooldown = hold;
  h.charging = false;
  h.action = null;
}

/** The person on team t whose player is nearest (x, y). Someone without a player counts as nearest. */
export function nearestHuman(t: Team, x: number, y: number): Human | null {
  let best: Human | null = null;
  let bd = Infinity;
  for (const h of t.humans) {
    if (!h.player) return h;
    const d = dist(h.player.x, h.player.y, x, y);
    if (d < bd) {
      bd = d;
      best = h;
    }
  }
  return best;
}

/** At kick-off, people take the taker (if it's their kick-off) and the players nearest the centre. */
export function assignHumansForKickoff(t: Team, first: Player | null): void {
  for (const p of t.players) p.human = null;
  const avail = t.outfield.filter((p) => p !== first).sort((a, b) => dist(a.x, a.y, CX, CY) - dist(b.x, b.y, CX, CY));
  if (first) avail.unshift(first);
  t.humans.forEach((h, i) => {
    const q = avail[i] ?? null;
    h.player = q;
    h.charging = false;
    if (q) q.human = h;
  });
}

/**
 * Who the change-player button would switch person h to right now: the free
 * teammate nearest where the ball is going. Null when the button does
 * something else (their player has the ball) or there is nobody to switch to.
 * The renderer marks this player, so the switch is never a surprise.
 */
export function switchTarget(m: Match, h: Human): Player | null {
  const b = m.ball;
  const p = h.player;
  if (!p || b.owner === p || m.restart?.taker === p) return null;
  if (m.phase !== 'play' && m.phase !== 'restart') return null;
  return nearest(
    h.team.outfield.filter((q) => !q.human && q.upright),
    b.x + b.vx * 0.25,
    b.y + b.vy * 0.25,
  );
}

/** The change-player button. The match won't switch them back straight away. */
export function switchToBall(m: Match, h: Human): void {
  const q = switchTarget(m, h);
  if (q) assignHuman(h, q, MANUAL_HOLD);
}

/** Right-stick flick: switch to the teammate in that direction. */
export function flickSwitch(m: Match, h: Human): void {
  const d = h.device;
  const mag = Math.hypot(d.rx, d.ry);
  if (mag < 0.3) h.flickReady = true;
  if (mag < 0.6 || !h.flickReady || !h.player || m.ball.owner === h.player) return;
  h.flickReady = false;
  const p = h.player;
  const ux = d.rx / mag;
  const uy = d.ry / mag;
  let best: Player | null = null;
  let bs = -Infinity;
  for (const q of h.team.outfield) {
    if (q === p || q.human || !q.upright) continue;
    const dd = dist(p.x, p.y, q.x, q.y);
    const c = ((q.x - p.x) * ux + (q.y - p.y) * uy) / (dd || 1);
    if (c < 0.5) continue;
    // Prefer teammates right in the flicked direction, then nearer ones.
    const s = c * 200 - dd * 0.5;
    if (s > bs) {
      bs = s;
      best = q;
    }
  }
  if (best) assignHuman(h, best, MANUAL_HOLD);
}

/**
 * Each step: a teammate who gains the ball is handed to the person who passed
 * it (or the nearest person), and when defending, the person moves to whichever
 * player is clearly closest to the ball.
 */
export function autoSwitch(m: Match): void {
  if (m.phase === 'goal' || m.phase === 'break') return;
  const b = m.ball;
  for (const t of m.teams) {
    if (!t.humans.length) continue;
    const o = b.owner;
    if (o && o.team === t) {
      if (!o.human && !o.isGK) {
        const h = b.kickedBy && b.kickedBy.team === t ? b.kickedBy : nearestHuman(t, o.x, o.y);
        if (h) assignHuman(h, o);
      }
      continue;
    }
    if (m.phase !== 'play') continue;
    // A pass to one of ours is on its way: pass-and-follow already chose.
    if (!o && b.receiver && b.receiver.team === t) continue;
    const px = b.x + b.vx * 0.2;
    const py = b.y + b.vy * 0.2;
    const best = nearest(t.outfield, px, py);
    if (!best || best.human) continue;
    const h = nearestHuman(t, px, py);
    if (!h || h.switchCooldown > 0 || h.charging) continue;
    const hp = h.player;
    if (hp && !hp.upright) continue;
    // Only switch when the new player is clearly closer, so control doesn't flicker.
    const hd = hp ? dist(hp.x, hp.y, px, py) : Infinity;
    if (dist(best.x, best.y, px, py) < hd - 25) assignHuman(h, best);
  }
}
