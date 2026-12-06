import { describe, expect, it } from 'vitest';
import { PITCH_H, STEP } from '../src/core/constants';
import { makeDevice, type Device } from '../src/core/input';
import { TEAMS } from '../src/data/teams';
import { Match, type MatchConfig } from '../src/game/match';

function play(cfg: MatchConfig, onStep?: (m: Match, i: number) => void): Match {
  const m = new Match(cfg);
  for (let i = 0; i < 200_000 && m.phase !== 'over'; i++) {
    onStep?.(m, i);
    m.step(STEP);
  }
  return m;
}

function assertSane(m: Match): void {
  for (const p of m.players) {
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  }
  expect(Number.isFinite(m.ball.x) && Number.isFinite(m.ball.y) && Number.isFinite(m.ball.z)).toBe(true);
}

/** A "player" who mashes buttons and waggles the stick at random. */
function masher(d: Device, i: number): void {
  if (i % 20 === 0) {
    const a = Math.random() * Math.PI * 2;
    d.x = Math.cos(a);
    d.y = Math.sin(a);
  }
  const wasA = d.a;
  const wasB = d.b;
  d.a = Math.random() < (wasA ? 0.9 : 0.05);
  d.b = Math.random() < 0.01;
  d.aPressed = d.a && !wasA;
  d.aReleased = !d.a && wasA;
  d.bPressed = d.b && !wasB;
}

describe('match simulation', () => {
  it('plays CPU vs CPU matches to full time with goals', () => {
    let goals = 0;
    const matches = 6;
    for (let k = 0; k < matches; k++) {
      const m = play({ home: TEAMS[k % TEAMS.length], away: TEAMS[(k + 3) % TEAMS.length], halfSeconds: 120, level: 1, humans: [] });
      expect(m.phase).toBe('over');
      expect(m.half).toBe(2);
      assertSane(m);
      goals += m.teams[0].score + m.teams[1].score;
    }
    // Lively but not absurd: roughly 1-8 goals per 4-minute match.
    expect(goals / matches).toBeGreaterThan(0.8);
    expect(goals / matches).toBeLessThan(10);
  });

  it('survives four button-mashing humans across both teams', () => {
    const devs = [0, 1, 2, 3].map((i) => makeDevice(`d${i}`, `D${i}`, 'gamepad'));
    const m = play(
      {
        home: TEAMS[0],
        away: TEAMS[1],
        halfSeconds: 60,
        level: 2,
        humans: devs.map((device, i) => ({ device, side: (i % 2) as 0 | 1 })),
      },
      (mm, i) => {
        devs.forEach((d) => masher(d, i));
        for (const h of mm.humans) {
          if (h.player) expect(h.player.human).toBe(h);
        }
        assertSane(mm);
      },
    );
    expect(m.phase).toBe('over');
    // Every human keeps a distinct player.
    const ps = m.humans.map((h) => h.player);
    expect(new Set(ps).size).toBe(ps.length);
  });

  it('lets two humans share a team against the CPU', () => {
    const devs = [0, 1].map((i) => makeDevice(`d${i}`, `D${i}`, 'keyboard'));
    const m = play(
      { home: TEAMS[2], away: TEAMS[3], halfSeconds: 60, level: 0, humans: devs.map((device) => ({ device, side: 0 as const })) },
      (_mm, i) => devs.forEach((d) => masher(d, i)),
    );
    expect(m.phase).toBe('over');
    expect(m.teams[0].humans.length).toBe(2);
    expect(m.teams[0].tuning.name).toBe('NORMAL');
    expect(m.teams[1].tuning.name).toBe('EASY');
  });

  it('swaps ends at half time', () => {
    const m = new Match({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 5, level: 1, humans: [] });
    expect(m.teams[0].dir).toBe(1);
    for (let i = 0; i < 60 * 60 && m.half === 1; i++) m.step(STEP);
    expect(m.half).toBe(2);
    expect(m.teams[0].dir).toBe(-1);
  });
});

describe('goals', () => {
  it('keeps the ball in the net during the celebration', () => {
    let total = 0;
    for (let k = 0; k < 4; k++) {
      const m = new Match({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 300, level: 2, humans: [] });
      let checked = 0;
      for (let i = 0; i < 60 * 600 && checked < 2; i++) {
        m.step(STEP);
        if (m.phase === 'goal' && m.phaseT < 0.5 && m.scorer) {
          const top = m.scorer.attackGoalY === 0;
          expect(top ? m.ball.y < 0 : m.ball.y > 880).toBe(true);
          checked++;
          total++;
          while (m.phase === 'goal') m.step(STEP);
        }
      }
    }
    expect(total).toBeGreaterThan(0);
  });

  it('reports events for the visual effects and caps the queue', () => {
    const m = new Match({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 60, level: 1, humans: [] });
    const seen = new Set<string>();
    for (let i = 0; i < 60 * 60; i++) {
      m.step(STEP);
      for (const e of m.events) seen.add(e.type);
      expect(m.events.length).toBeLessThanOrEqual(64);
      if (i % 2) m.events.length = 0; // a renderer would drain these each frame
    }
    expect(seen.has('kick')).toBe(true);
  });
});

/** A match with one human on the home side and the clock frozen in open play. */
function setupHuman(): { m: Match; d: Device } {
  const d = makeDevice('kb1', 'KEYS', 'keyboard');
  const m = new Match({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 600, level: 1, humans: [{ device: d, side: 0 }] });
  m.phase = 'play';
  m.restart = null;
  for (const p of m.players) p.locked = false;
  return { m, d };
}

function press(d: Device, a: boolean, b = false): void {
  d.aPressed = a && !d.a;
  d.aReleased = !a && d.a;
  d.bPressed = b && !d.b;
  d.a = a;
  d.b = b;
}

describe('feedback fixes', () => {
  it('a chipped pass is not plucked out of the air by an opponent under it', () => {
    let reached = 0;
    for (let k = 0; k < 20; k++) {
      const m = new Match({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 600, level: 2, humans: [] });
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
      m.lobTo(p, q.x, q.y, null, q);
      for (let i = 0; i < 120 && !m.ball.owner && m.ball.lofted; i++) m.step(STEP);
      if (m.ball.owner !== opp) reached++;
    }
    expect(reached).toBe(20);
  });

  it('a human receiver runs to meet the pass even while holding the stick the other way', () => {
    const { m, d } = setupHuman();
    const home = m.teams[0];
    const [p, q] = [home.players[6], home.players[9]];
    for (const o of m.teams[1].players) o.x = 20; // opponents out of the way
    p.x = 280; p.y = 300; q.x = 280; q.y = 480;
    m.ball.place(p.x, p.y + 4);
    m.ball.owner = p;
    m.assignHuman(m.humans[0], p);
    m.passTo(p, q, m.humans[0]);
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
      const { m, d } = setupHuman();
      const home = m.teams[0];
      const p = home.players[9];
      for (const o of m.teams[1].players) if (!o.isGK) o.x = 20;
      p.x = 280 + (k % 3) * 30 - 30;
      p.y = PITCH_H - 160;
      m.assignHuman(m.humans[0], p);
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
    m.ball.owner = null;
    m.ball.lastTouch = m.teams[1].players[5];
    m.ball.x = -5;
    m.ball.y = 400;
    m.ball.px = 2;
    m.ball.py = 400;
    m.step(STEP);
    const r = m.restart!;
    expect(r.type).toBe('throwin');
    expect(r.team).toBe(home);
    for (let i = 0; i < 300 && !m.restart!.ready; i++) m.step(STEP);
    // Call a teammate, wait for him, then throw: it should reach him.
    press(d, false, true);
    m.step(STEP);
    press(d, false, false);
    const called = m.restart!.called!;
    expect(called).toBeTruthy();
    for (let i = 0; i < 180; i++) m.step(STEP);
    const [sx, sy] = m.shortSpot(m.restart!);
    expect(Math.hypot(called.x - sx, called.y - sy)).toBeLessThan(12);
    // Face the called player and tap kick.
    const t = m.restart!.taker;
    d.x = called.x - t.x;
    d.y = called.y - t.y;
    const l = Math.hypot(d.x, d.y);
    d.x /= l;
    d.y /= l;
    m.step(STEP);
    press(d, true);
    m.step(STEP);
    press(d, false);
    d.x = d.y = 0;
    let got = false;
    for (let i = 0; i < 120 && !got; i++) {
      m.step(STEP);
      got = m.ball.owner === called;
    }
    expect(got).toBe(true);

    // Now throw it straight down the line and out: it is taken again by the same team.
    m.phase = 'play';
    m.ball.lastTouch = m.teams[1].players[5];
    m.ball.owner = null;
    m.ball.x = -5;
    m.ball.px = 2;
    m.step(STEP);
    for (let i = 0; i < 300 && !m.restart!.ready; i++) m.step(STEP);
    const taker = m.restart!.taker;
    m.kick(taker, 0, 0, 0, m.humans[0]);
    m.ball.vx = -150;
    for (let i = 0; i < 60 && m.phase === 'play'; i++) m.step(STEP);
    expect(m.phase).toBe('restart');
    expect(m.restart!.type).toBe('throwin');
    expect(m.restart!.team).toBe(home);
  });
});
