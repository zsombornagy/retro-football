import { clamp, nearest, norm } from '../../engine/math';
import type { Device } from '../../engine/input';
import type { Action, Human } from '../sim/human';
import { assistedPass, finesseShot, lobOrCross, shoot, throughBall } from '../sim/kicks';
import type { Match } from '../sim/match';
import { aimAssist } from '../sim/passing';
import type { Player } from '../sim/player';
import { canSlide, standingTackle, startSlide } from '../sim/touches';
import { MAX_CHARGE } from '../sim/tuning';
import { MODERN_KEYS } from './keymaps';
import type { ControlScheme } from './schemes';
import { onSetPiece, takeSetPiece } from './set-pieces';

/**
 * The modern layout, modelled on today's console football games.
 *
 *              with the ball            without it
 *   A  (pass)  pass, hold for pace      hold: chase the ball
 *   X  (shoot) shoot, hold for power    slide tackle
 *   B  (lob)   lob / cross              standing tackle
 *   Y          through ball             -
 *   LB         make a run               change player
 *   RB         finesse (with shoot)     teammate presses too
 *   RT         sprint                   sprint
 */

const HELD: Record<Action, (d: Device) => boolean> = {
  pass: (d) => d.held.a,
  shoot: (d) => d.held.x,
  lob: (d) => d.held.b,
  through: (d) => d.held.y,
};

function pressedAction(d: Device): Action | null {
  const p = d.pressed;
  return p.x ? 'shoot' : p.a ? 'pass' : p.b ? 'lob' : p.y ? 'through' : null;
}

/** The stick direction if it is pushed, otherwise the way the player faces. */
export function aimOf(h: Human, p: Player): [number, number] {
  const d = h.device;
  return Math.hypot(d.x, d.y) > 0.3 ? norm(d.x, d.y) : [p.fx, p.fy];
}

function release(m: Match, h: Human, p: Player, a: Action, power: number): void {
  const [dx, dy] = aimOf(h, p);
  switch (a) {
    case 'pass':
      assistedPass(m, p, dx, dy, power, h);
      break;
    case 'through':
      throughBall(m, p, dx, dy, power, h);
      break;
    case 'lob':
      p.fx = dx;
      p.fy = dy;
      lobOrCross(m, p, h);
      break;
    case 'shoot':
      if (h.device.held.rb) finesseShot(m, p, dx, dy, h);
      else {
        const [ax, ay] = aimAssist(p, dx, dy);
        shoot(m, p, ax, ay, power, h);
      }
      break;
  }
}

/** Teammate press: the nearest computer teammate also goes for the ball. */
function teamPress(m: Match, p: Player): void {
  const b = m.ball;
  const chaser = m.chaserOf(p.team);
  const q = nearest(p.team.outfield.filter((o) => o !== p && !o.human && o.upright && o !== chaser), b.x, b.y);
  if (q) q.pressT = 0.3;
}

/** "Make a run": the most useful forward sprints in behind the defence. */
function callRun(p: Player): void {
  const t = p.team;
  const ahead = t.outfield.filter((o) => o !== p && !o.human && t.ahead(o.y, p.y) > -20);
  const q = nearest(ahead.filter((o) => o.role === 'FWD'), p.x, p.y) ?? nearest(ahead, p.x, p.y);
  if (q) q.runT = 2;
}

export const modern: ControlScheme = {
  id: 'modern',
  name: 'MODERN',
  description: 'MODERN: PASS, SHOOT, LOB, THROUGH BALL AND SPRINT BUTTONS',
  keyboard: MODERN_KEYS,
  primary: { button: 'a', name: 'PASS' },
  switchButton: 'lb',
  switchPressed: (d) => d.pressed.lb,
  bumpSteal: 0.15,
  sprint: (d) => d.held.rt,
  kickPressed: (d) => d.pressed.a,
  chase: (d) => d.held.a,

  act(m, h, p, dt) {
    const d = h.device;
    const b = m.ball;
    const pressed = pressedAction(d);
    if (b.owner === p) {
      const r = onSetPiece(m, p);
      if (r) {
        takeSetPiece(m, h, p, r, dt, {
          call: d.pressed.lb,
          instantLong: d.pressed.x ? 1 : d.pressed.b ? 0.5 : null,
          kickPressed: d.pressed.a,
          kickHeld: d.held.a,
        });
        return;
      }
      // Press to start charging the action, release (or reach full power) to do it.
      if (pressed && !h.action) {
        h.action = pressed;
        h.charge = 0;
        h.charging = true;
      }
      if (h.action) {
        if (HELD[h.action](d) && h.charge < MAX_CHARGE) h.charge += dt;
        else {
          const a = h.action;
          h.cancelKick();
          if (b.owner === p) release(m, h, p, a, clamp(h.charge / MAX_CHARGE, 0, 1));
        }
      }
      if (b.owner === p && d.pressed.lb) callRun(p);
      return;
    }
    h.cancelKick();
    if (pressed) {
      // Remembered briefly: pressing just before the ball arrives is a first-time kick.
      h.queued = pressed;
      h.queuedT = 0.3;
    }
    if (p.locked || !p.upright) return;
    if (d.pressed.x && canSlide(m, p)) startSlide(m, p);
    else if (d.pressed.b && b.owner && b.owner.team !== p.team) standingTackle(m, p, h);
    if (d.held.rb && m.phase === 'play' && b.owner && b.owner.team !== p.team) teamPress(m, p);
  },

  onReceive(m, h, p) {
    const a = h.queued;
    if (!a) return;
    h.queued = null;
    if (HELD[a](h.device)) {
      // Still holding: carry on charging it.
      h.action = a;
      h.charging = true;
      h.charge = 0;
    } else {
      release(m, h, p, a, 0.5); // first time
    }
  },

  hint(m, h, label) {
    const p = h.player;
    if (!p) return '';
    const [pass, shoot, lob, through, sw, sprint] = [label('a'), label('x'), label('b'), label('y'), label('lb'), label('rt')];
    const r = m.restart;
    const b = m.ball;
    if (m.phase === 'restart' && r?.taker === p && r.ready) {
      if (r.type === 'kickoff') return `${pass}: PASS TO START`;
      if (r.type === 'throwin') return `${pass}: SHORT  ${lob}: LONG THROW  ${sw}: CALL A MATE`;
      if (r.type === 'corner') return `${pass}: SHORT  ${lob}: CROSS  ${shoot}: HARD CROSS  ${sw}: CALL`;
      if (r.type === 'freekick') return `STICK: AIM  ${pass} PASS  ${shoot} SHOOT  ${lob} LOB  ${through} THROUGH`;
      if (r.type === 'penalty') return `STICK: AIM  HOLD ${shoot} TO SHOOT (LONGER = HARDER)`;
      return '';
    }
    if (m.phase !== 'play') return '';
    if (b.owner === p) return `${pass} PASS  ${shoot} SHOOT  ${lob} LOB  ${through} THROUGH  ${sw} RUN  ${sprint} SPRINT`;
    if (b.receiver === p && !b.owner) return `BALL COMING!  PRESS ${pass} OR ${shoot} FOR A FIRST-TIME KICK`;
    if (b.owner && b.owner.team === p.team) return `${sw}: CHANGE PLAYER  ${sprint}: SPRINT`;
    return `HOLD ${pass}: CHASE  ${lob}: TACKLE  ${shoot}: SLIDE  ${sw}: CHANGE  ${sprint}: SPRINT`;
  },
};
