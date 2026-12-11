import { describe, expect, it } from 'vitest';
import { makeDevice } from '../src/engine/input';
import { PITCH_H, STEP } from '../src/game/config';
import { assignHuman } from '../src/game/control/switching';
import { speedOf } from '../src/game/sim/movement';
import { TEAMS } from '../src/data/teams';
import { assertSane, masher, onBall, play, setupHuman, tap, throwInToHome, waitForTaker } from './helpers';

describe('modern controls', () => {
  it('survives four players mashing every modern button', () => {
    const devs = [0, 1, 2, 3].map((i) => makeDevice(`d${i}`, `D${i}`, 'gamepad'));
    const m = play(
      { home: TEAMS[4], away: TEAMS[5], halfSeconds: 60, level: 1, scheme: 'modern', humans: devs.map((device, i) => ({ device, side: (i % 2) as 0 | 1 })) },
      (mm, i) => {
        devs.forEach((d) => masher(d, i, ['a', 'b', 'x', 'y', 'lb', 'rb', 'rt']));
        for (const h of mm.humans) if (h.player) expect(h.player.human).toBe(h);
        assertSane(mm);
      },
    );
    expect(m.phase).toBe('over');
    const ps = m.humans.map((h) => h.player);
    expect(new Set(ps).size).toBe(ps.length);
  });

  it('passes to the teammate nearest where the stick points, even if it is a bit off', () => {
    const { m, d, p } = onBall();
    const q = m.teams[0].players[9];
    q.x = 380;
    q.y = 470; // down and to the right
    // Point straight down: about 45 degrees off, but still the obvious pass.
    for (const o of m.teams[0].outfield) if (o !== p && o !== q) o.x = 30;
    d.x = 0;
    d.y = 1;
    tap(m, d, 'a');
    expect(m.ball.receiver).toBe(q);
    let got = false;
    for (let i = 0; i < 240 && !got; i++) {
      m.step(STEP);
      got = m.ball.owner === q;
    }
    expect(got).toBe(true);
  });

  it('sprinting is faster than a CPU player, and runs out of puff', () => {
    const { m, d, p } = onBall();
    const h = m.humans[0];
    // The other keeper holds on to the ball, so nobody else gets it.
    const gk = m.teams[1].keeper;
    m.ball.owner = gk;
    gk.holding = true;
    gk.aiTimer = 100;

    d.x = 1;
    d.held.rt = true;
    h.switchCooldown = 100; // stay on this player
    m.step(STEP);
    const cpu = m.teams[1].players[5];
    expect(speedOf(m, p)).toBeGreaterThan(speedOf(m, cpu) * 1.3);
    for (let i = 0; i < 60 * 6; i++) m.step(STEP);
    expect(p.stamina).toBeLessThan(0.1);
    expect(h.sprinting).toBe(false);
  });

  it('the standing tackle often wins the ball from a dribbler', () => {
    let won = 0;
    for (let k = 0; k < 30; k++) {
      const { m, d } = setupHuman('modern', k);
      const me = m.teams[0].players[6];
      assignHuman(m.humans[0], me);
      const o = m.teams[1].players[6];
      o.x = 280;
      o.y = 400;
      me.x = 280;
      me.y = 396;
      m.ball.place(o.x, o.y + 4);
      m.ball.owner = o;
      tap(m, d, 'b');
      for (let i = 0; i < 30 && me.state === 'lunge'; i++) m.step(STEP);
      if (m.ball.owner === me) won++;
    }
    expect(won).toBeGreaterThan(10);
  });

  it('a finesse shot curls in at the far post', () => {
    let goals = 0;
    for (let k = 0; k < 10; k++) {
      const { m, d, p } = onBall();
      p.x = 200 + k * 16;
      p.y = PITCH_H - 150;
      m.teams[1].keeper.x = -40; // no keeper, just checking it goes in
      m.ball.place(p.x, p.y + 4);
      m.ball.owner = p;
      d.x = 0;
      d.y = 1;
      // Hold finesse (RB) and tap shoot (X).
      d.held.rb = true;
      d.held.x = d.pressed.x = true;
      m.step(STEP);
      d.held.x = d.pressed.x = false;
      d.released.x = true;
      m.step(STEP);
      d.held.rb = false;
      d.y = 0;
      for (let i = 0; i < 120 && m.phase === 'play'; i++) m.step(STEP);
      if (m.phase === 'goal') goals++;
    }
    expect(goals).toBeGreaterThanOrEqual(8);
  });

  it('switch calls a teammate over at a throw-in', () => {
    const { m, d } = setupHuman('modern');
    throwInToHome(m);
    waitForTaker(m);
    tap(m, d, 'lb');
    expect(m.restart!.called).toBeTruthy();
  });
});
