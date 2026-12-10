import { describe, expect, it } from 'vitest';
import { makeDevice } from '../src/engine/input';
import { PITCH_H, STEP } from '../src/game/config';
import type { MatchEventType } from '../src/game/sim/events';
import { Match } from '../src/game/sim/match';
import { TEAMS } from '../src/data/teams';
import { assertSane, masher, play } from './helpers';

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

  it('replays exactly from the same seed', () => {
    const run = (seed: number) => {
      const m = play({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 60, level: 2, humans: [], seed });
      return [m.teams[0].score, m.teams[1].score, m.ball.x, m.ball.y, ...m.players.map((p) => p.x + p.y)];
    };
    expect(run(42)).toEqual(run(42));
    expect(run(42)).not.toEqual(run(43));
  });

  it('survives four button-mashing people across both teams', () => {
    const devs = [0, 1, 2, 3].map((i) => makeDevice(`d${i}`, `D${i}`, 'gamepad'));
    const m = play(
      { home: TEAMS[0], away: TEAMS[1], halfSeconds: 60, level: 2, scheme: 'classic', humans: devs.map((device, i) => ({ device, side: (i % 2) as 0 | 1 })) },
      (mm, i) => {
        devs.forEach((d) => masher(d, i));
        for (const h of mm.humans) if (h.player) expect(h.player.human).toBe(h);
        assertSane(mm);
      },
    );
    expect(m.phase).toBe('over');
    // Every person keeps a distinct player.
    const ps = m.humans.map((h) => h.player);
    expect(new Set(ps).size).toBe(ps.length);
  });

  it('lets two people share a team against the CPU', () => {
    const devs = [0, 1].map((i) => makeDevice(`d${i}`, `D${i}`, 'keyboard'));
    const m = play(
      { home: TEAMS[2], away: TEAMS[3], halfSeconds: 60, level: 0, scheme: 'classic', humans: devs.map((device) => ({ device, side: 0 as const })) },
      (_mm, i) => devs.forEach((d) => masher(d, i)),
    );
    expect(m.phase).toBe('over');
    expect(m.teams[0].humans.length).toBe(2);
    expect(m.teams[0].cpu.name).toBe('TEAMMATES');
    expect(m.teams[1].cpu.name).toBe('EASY');
  });

  it('swaps ends at half time', () => {
    const m = new Match({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 5, level: 1, humans: [] });
    expect(m.teams[0].attackDir).toBe(1);
    for (let i = 0; i < 60 * 60 && m.half === 1; i++) m.step(STEP);
    expect(m.half).toBe(2);
    expect(m.teams[0].attackDir).toBe(-1);
  });
});

describe('goals and events', () => {
  it('keeps the ball in the net during the celebration', () => {
    let total = 0;
    for (let k = 0; k < 4; k++) {
      const m = new Match({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 300, level: 2, humans: [], seed: k + 1 });
      let checked = 0;
      for (let i = 0; i < 60 * 600 && checked < 2; i++) {
        m.step(STEP);
        if (m.phase === 'goal' && m.phaseT < 0.5 && m.scorer) {
          const top = m.scorer.attackGoalY === 0;
          expect(top ? m.ball.y < 0 : m.ball.y > PITCH_H).toBe(true);
          checked++;
          total++;
          while (m.phase === 'goal') m.step(STEP);
        }
      }
    }
    expect(total).toBeGreaterThan(0);
  });

  it('tells listeners what happens, from the opening kick-off on', () => {
    const m = new Match({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 30, level: 1, humans: [] });
    const seen = new Set<MatchEventType>();
    const stop = m.on((e) => seen.add(e.type));
    for (let i = 0; i < 60 * 40 && m.phase !== 'over'; i++) m.step(STEP);
    for (const t of ['kickoff', 'kick', 'pass', 'possess', 'halftime'] as const) expect(seen.has(t), t).toBe(true);
    // Unsubscribing stops delivery.
    stop();
    seen.clear();
    for (let i = 0; i < 600; i++) m.step(STEP);
    expect(seen.size).toBe(0);
  });
});
