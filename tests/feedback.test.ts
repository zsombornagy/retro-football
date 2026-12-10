import { describe, expect, it } from 'vitest';
import { PITCH_H, PITCH_W, STEP } from '../src/game/config';
import { assignHuman } from '../src/game/control/switching';
import { kick, lobTo, passTo } from '../src/game/sim/kicks';
import { Match } from '../src/game/sim/match';
import { shortSpot } from '../src/game/sim/restarts';
import { TEAMS } from '../src/data/teams';
import { hold, setupHuman, throwInToHome, waitForTaker } from './helpers';

/** Each test here is a complaint from a real playtest, turned into a scenario. */
describe('playtest feedback', () => {
  it('a chipped pass is not plucked out of the air by an opponent under it', () => {
    let reached = 0;
    for (let k = 0; k < 20; k++) {
      const m = new Match({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 600, level: 2, humans: [], seed: k });
      m.phase = 'play';
      m.restart = null;
      const home = m.teams[0];
      const [p, q] = [home.players[6], home.players[9]];
      p.x = 200; p.y = 300; q.x = 200; q.y = 480;
      // An opponent stands right in the path, halfway along.
      const opp = m.teams[1].players[5];
      opp.x = 200; opp.y = 390;
      m.ball.place(p.x, p.y + 4);
      m.ball.owner = p;
      lobTo(m, p, q.x, q.y, null, q);
      for (let i = 0; i < 120 && !m.ball.owner && m.ball.lofted; i++) m.step(STEP);
      if (m.ball.owner !== opp) reached++;
    }
    expect(reached).toBe(20);
  });

  it('a receiver runs to meet the pass even while holding the stick the other way', () => {
    const { m, d } = setupHuman();
    const home = m.teams[0];
    const [p, q] = [home.players[6], home.players[9]];
    for (const o of m.teams[1].players) o.x = 20; // opponents out of the way
    p.x = 280; p.y = 300; q.x = 280; q.y = 480;
    m.ball.place(p.x, p.y + 4);
    m.ball.owner = p;
    assignHuman(m.humans[0], p);
    passTo(m, p, q, m.humans[0]);
    expect(m.humans[0].player).toBe(q);
    d.y = 1; // still pushing "down", the direction of the pass
    let got = false;
    for (let i = 0; i < 240 && !got; i++) {
      m.step(STEP);
      got = m.ball.owner === q;
    }
    expect(got).toBe(true);
  });

  it('the keeper stops most attackers walking the ball into the net', () => {
    let goals = 0;
    const N = 30;
    for (let k = 0; k < N; k++) {
      const { m, d } = setupHuman('classic', k);
      const p = m.teams[0].players[9];
      for (const o of m.teams[1].outfield) o.x = 20;
      p.x = 280 + (k % 3) * 30 - 30;
      p.y = PITCH_H - 160;
      assignHuman(m.humans[0], p);
      m.ball.place(p.x, p.y + 4);
      m.ball.owner = p;
      d.y = 1;
      for (let i = 0; i < 60 * 5 && m.phase === 'play'; i++) m.step(STEP);
      if (m.phase === 'goal') goals++;
    }
    expect(goals / N).toBeLessThan(0.35);
  });

  it('retakes a throw-in that goes straight out, and calls a teammate over for a short one', () => {
    const { m, d } = setupHuman();
    const home = m.teams[0];
    throwInToHome(m);
    const r = m.restart!;
    expect(r.type).toBe('throwin');
    expect(r.team).toBe(home);
    waitForTaker(m);
    // Call a teammate, wait for him, then throw: it should reach him.
    hold(d, { b: true });
    m.step(STEP);
    hold(d, {});
    const called = m.restart!.called!;
    expect(called).toBeTruthy();
    for (let i = 0; i < 180; i++) m.step(STEP);
    const [sx, sy] = shortSpot(m.restart!);
    expect(Math.hypot(called.x - sx, called.y - sy)).toBeLessThan(12);
    // Face the called player and tap kick.
    const t = m.restart!.taker;
    const l = Math.hypot(called.x - t.x, called.y - t.y);
    d.x = (called.x - t.x) / l;
    d.y = (called.y - t.y) / l;
    m.step(STEP);
    hold(d, { a: true });
    m.step(STEP);
    hold(d, {});
    d.x = d.y = 0;
    let got = false;
    for (let i = 0; i < 120 && !got; i++) {
      m.step(STEP);
      got = m.ball.owner === called;
    }
    expect(got).toBe(true);

    // Now throw it straight down the line and out: it is taken again by the same team.
    m.phase = 'play';
    throwInToHome(m);
    waitForTaker(m);
    const taker = m.restart!.taker;
    kick(m, taker, 0, 0, 0, m.humans[0]);
    m.ball.vx = -150;
    for (let i = 0; i < 60 && m.phase === 'play'; i++) m.step(STEP);
    expect(m.phase).toBe('restart');
    expect(m.restart!.type).toBe('throwin');
    expect(m.restart!.team).toBe(home);
  });

  it('an angled throw-in, held stick and all, does not go straight back out', () => {
    for (const [left, dirY] of [[true, 1], [true, -1], [false, 1], [false, -1]] as const) {
      const { m, d } = setupHuman();
      m.ball.owner = null;
      m.ball.lastTouch = m.teams[1].players[5];
      m.ball.x = left ? -5 : PITCH_W + 5;
      m.ball.px = left ? 2 : PITCH_W - 2;
      m.ball.y = m.ball.py = 400;
      m.step(STEP);
      waitForTaker(m);
      const r = m.restart!;
      // Push the stick as far along the line as the game allows, and keep holding it.
      d.x = r.fx * 0.5;
      d.y = dirY * Math.sqrt(1 - 0.25);
      // No teammate to aim at: the throw just goes where the taker faces.
      for (const p of r.team.players) if (p !== r.taker) [p.x, p.y] = [PITCH_W / 2, dirY > 0 ? 80 : PITCH_H - 80];
      m.step(STEP);
      hold(d, { a: true });
      m.step(STEP);
      hold(d, {});
      m.step(STEP);
      expect(m.phase).toBe('play');
      for (let i = 0; i < 20; i++) m.step(STEP);
      expect(m.restart?.type).not.toBe('throwin');
    }
  });
});
