import type { Kit } from '../../data/teams';
import type { Ball } from '../sim/ball';
import type { Official } from '../sim/official';
import type { Match } from '../sim/match';
import type { Player } from '../sim/player';
import { drawShadow, drawSprite, facingOf, getSprite, type Pose } from './sprites';

/**
 * Drawing the things that move: players and the ball. The pitch is seen from
 * slightly south, so height (z) is drawn as an upward offset, and shadows stay
 * on the ground. Shadows are a separate pass, drawn before any sprite, so a
 * shadow never lands on top of a player standing behind it.
 */

/** What a player sprite should show right now. */
function poseOf(m: Match, p: Player, time: number): { pose: Pose; frame: number; lift: number; facing: ReturnType<typeof facingOf> } {
  let facing = facingOf(p.fx, p.fy);
  if (p.state === 'slide' || (p.state === 'down' && !p.isGK)) return { pose: 'slide', frame: 0, lift: 0, facing };
  if (p.state === 'dive' || p.state === 'down') {
    return { pose: 'dive', frame: 0, lift: p.state === 'dive' ? 4 : 0, facing: p.fx < 0 ? 'left' : 'right' };
  }
  if (p.state === 'lunge') return { pose: 'lunge', frame: 0, lift: 0, facing };
  if (p.holding && m.ball.owner === p) return { pose: 'hold', frame: 0, lift: 0, facing };
  if (m.phase === 'goal' && m.scorer === p.team) {
    facing = 'front';
    return { pose: 'cheer', frame: Math.floor(time * 6 + p.index) % 4, lift: 0, facing };
  }
  const frame = Math.hypot(p.vx, p.vy) > 10 ? Math.floor(p.anim * 2) % 4 : 0;
  return { pose: 'run', frame, lift: 0, facing };
}

export function drawPlayerShadow(g: CanvasRenderingContext2D, p: Player, sx: number, sy: number): void {
  const lying = p.state === 'slide' || p.state === 'dive' || p.state === 'down';
  drawShadow(g, sx, sy, lying ? 11 : 7);
}

export function drawPlayer(g: CanvasRenderingContext2D, m: Match, p: Player, sx: number, sy: number, time: number): void {
  const { pose, frame, lift, facing } = poseOf(m, p, time);
  drawSprite(g, getSprite(p.team.kit, p.look, p.isGK, facing, pose, frame), sx, sy - lift);
}

/** The referee's all-black kit. */
const REF_KIT: Kit = { shirt: '#1c1c24', shirt2: '#1c1c24', pattern: 'plain', shorts: '#1c1c24', socks: '#1c1c24', gk: '#1c1c24' };
const CARD_COLORS = { yellow: '#ffd800', red: '#e8202a' } as const;

export function drawOfficialShadow(g: CanvasRenderingContext2D, sx: number, sy: number): void {
  drawShadow(g, sx, sy, 7);
}

/** The referee: a running figure in black, holding a card up high when he shows one. */
export function drawOfficial(g: CanvasRenderingContext2D, o: Official, sx: number, sy: number): void {
  const frame = Math.hypot(o.vx, o.vy) > 10 ? Math.floor(o.anim * 2) % 4 : 0;
  drawSprite(g, getSprite(REF_KIT, o.look, false, facingOf(o.fx, o.fy), 'run', frame), sx, sy);
  if (o.card && o.showing) {
    // Arm up, card high.
    g.fillStyle = '#10161e';
    g.fillRect(sx + 3, sy - 27, 5, 7);
    g.fillRect(sx + 4, sy - 20, 2, 5);
    g.fillStyle = CARD_COLORS[o.card];
    g.fillRect(sx + 4, sy - 26, 3, 5);
    g.fillStyle = o.look.skin;
    g.fillRect(sx + 4, sy - 21, 1, 5);
  }
}

/** The ball's shadow shrinks and fades as the ball rises. */
export function drawBallShadow(g: CanvasRenderingContext2D, b: Ball, sx: number, sy: number): void {
  const high = b.z > 12;
  g.fillStyle = `rgba(0,0,0,${high ? 0.22 : 0.35})`;
  g.fillRect(sx - 1, sy, high ? 2 : 3, 1);
}

export function drawBall(g: CanvasRenderingContext2D, b: Ball, sx: number, sy: number): void {
  const z = Math.round(b.z);
  const big = z > 14; // a touch bigger when high in the air, for depth
  const y = sy - 2 - z - (big ? 1 : 0);
  const s = big ? 4 : 3;
  g.fillStyle = '#1a1e28';
  g.fillRect(sx - 2, y, s + 2, s);
  g.fillRect(sx - 1, y - 1, s, s + 2);
  g.fillStyle = '#ffffff';
  g.fillRect(sx - 1, y, s, s);
  // One grey pixel walks round the ball as it rolls.
  g.fillStyle = '#8a8f9a';
  const f = Math.floor(b.spin / 6) % 4;
  g.fillRect(sx - 1 + (f === 1 || f === 2 ? s - 1 : 0), y + (f >= 2 ? s - 1 : 0), 1, 1);
}
