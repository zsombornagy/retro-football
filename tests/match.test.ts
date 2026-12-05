import { describe, expect, it } from 'vitest';
import { STEP } from '../src/core/constants';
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
