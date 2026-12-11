import { clamp, dist } from '../../engine/math';
import type { Device } from '../../engine/input';
import { CX } from '../config';
import type { Human } from '../sim/human';
import { lobOrCross, passDirection, shoot } from '../sim/kicks';
import type { Match } from '../sim/match';
import { aimAssist } from '../sim/passing';
import type { Player } from '../sim/player';
import { canSlide, startSlide } from '../sim/touches';
import { MAX_CHARGE, TAP_TIME } from '../sim/tuning';
import { CLASSIC_KEYS } from './keymaps';
import type { ControlScheme } from './schemes';
import { onSetPiece, takeSetPiece } from './set-pieces';

/**
 * The classic two-button layout of 16-bit football games.
 *
 *            with the ball                          without it
 *   kick     tap: pass where you face, hold: shoot  slide tackle
 *   other    high ball / cross                      change player
 *
 * On a gamepad either face button of a pair works (A/X kick, B/Y other), and
 * either RT or RB sprints.
 */

const kickHeld = (d: Device) => d.held.a || d.held.x;
const kickPressed = (d: Device) => d.pressed.a || d.pressed.x;
const otherPressed = (d: Device) => d.pressed.b || d.pressed.y;

/** Kick released: a tap passes, a longer press shoots, harder the longer it was held. */
function release(m: Match, h: Human, p: Player): void {
  h.charging = false;
  if (m.ball.owner !== p) return;
  if (h.charge < TAP_TIME) {
    passDirection(m, p, p.fx, p.fy, h);
  } else {
    const power = clamp((h.charge - TAP_TIME) / (MAX_CHARGE - TAP_TIME), 0, 1);
    const [ax, ay] = aimAssist(p, p.fx, p.fy);
    shoot(m, p, ax, ay, power, h);
  }
}

export const classic: ControlScheme = {
  id: 'classic',
  name: 'CLASSIC',
  description: 'CLASSIC: ONE KICK BUTTON AND ONE SWITCH BUTTON',
  keyboard: CLASSIC_KEYS,
  primary: { button: 'a', name: 'KICK' },
  switchButton: 'b',
  switchPressed: otherPressed,
  bumpSteal: 0.3,
  sprint: (d) => d.held.rt || d.held.rb,
  kickPressed,
  chase: () => false,

  act(m, h, p, dt) {
    const d = h.device;
    const b = m.ball;
    if (b.owner === p) {
      const r = onSetPiece(m, p);
      if (r) {
        takeSetPiece(m, h, p, r, dt, { call: otherPressed(d), instantLong: null, kickPressed: kickPressed(d), kickHeld: kickHeld(d) });
        return;
      }
      if (kickPressed(d)) {
        h.charging = true;
        h.charge = 0;
      }
      if (h.charging) {
        if (kickHeld(d)) {
          h.charge += dt;
          if (h.charge >= MAX_CHARGE) release(m, h, p);
        } else {
          release(m, h, p);
        }
      }
      if (b.owner === p && otherPressed(d)) {
        h.charging = false;
        lobOrCross(m, p, h);
      }
      return;
    }
    h.charging = false;
    if (p.locked || !p.upright) return;
    if (kickPressed(d) && canSlide(m, p)) startSlide(m, p);
  },

  onReceive(m, h, p) {
    if (h.kickBuffer <= 0) return;
    if (kickHeld(h.device)) {
      // Still holding kick: it's charging up a shot.
      h.charging = true;
      h.charge = 0;
      return;
    }
    // Tapped kick just before the ball arrived: a first-time shot near goal, a pass elsewhere.
    h.kickBuffer = 0;
    if (dist(p.x, p.y, CX, p.team.attackGoalY) < 220) {
      const [ax, ay] = aimAssist(p, p.fx, p.fy);
      shoot(m, p, ax, ay, 0.6, h);
    } else {
      passDirection(m, p, p.fx, p.fy, h);
    }
  },

  hint(m, h, label) {
    const p = h.player;
    if (!p) return '';
    const kick = label('a');
    const other = label('b');
    const r = m.restart;
    const b = m.ball;
    if (m.phase === 'restart' && r?.taker === p && r.ready) {
      if (r.type === 'kickoff') return `TAP ${kick}: PASS TO START`;
      if (r.type === 'throwin') return `TAP ${kick}: SHORT THROW  HOLD: LONG  ${other}: CALL A MATE`;
      if (r.type === 'corner') return `TAP ${kick}: SHORT PASS  HOLD: CROSS  ${other}: CALL A MATE`;
      if (r.type === 'freekick') return `AIM, THEN TAP ${kick}: PASS  HOLD: SHOOT  ${other}: HIGH BALL`;
      if (r.type === 'penalty') return `AIM, THEN HOLD ${kick} TO SHOOT`;
      return '';
    }
    if (m.phase !== 'play') return '';
    if (b.owner === p) return `TAP ${kick}: PASS  HOLD ${kick}: SHOOT  ${other}: HIGH BALL`;
    if (b.receiver === p && !b.owner) return 'BALL COMING TO YOU!';
    return `${kick}: SLIDE TACKLE  ${other}: CHANGE PLAYER`;
  },
};
