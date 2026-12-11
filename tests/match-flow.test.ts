import { describe, expect, it } from 'vitest';
import { makeDevice } from '../src/engine/input';
import { STEP } from '../src/game/config';
import { Match } from '../src/game/sim/match';
import type { MatchEvent } from '../src/game/sim/events';
import { TEAMS } from '../src/data/teams';
import { squadOf } from '../src/data/squads';
import { masher, play } from './helpers';

describe('added time', () => {
  it('shows the board at 45 and 90, plays on past them, and the clock reads 45+', () => {
    const m = new Match({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 45, level: 1, humans: [], seed: 3 });
    const added: number[] = [];
    let labels = new Set<string>();
    m.on((e: MatchEvent) => {
      if (e.type === 'addedtime') added.push(e.minutes);
    });
    let endOfFirst = 0;
    for (let i = 0; i < 60 * 200 && m.phase !== 'over'; i++) {
      m.step(STEP);
      labels.add(m.clockLabel());
      if (m.half === 1 && m.phase === 'break' && !endOfFirst) endOfFirst = m.clock;
    }
    expect(m.phase).toBe('over');
    expect(added.length).toBe(2);
    for (const a of added) expect(a).toBeGreaterThanOrEqual(1);
    // One match minute is one real second here: the first half ran past 45.
    expect(endOfFirst).toBeGreaterThanOrEqual(45 + added[0] - 0.01);
    expect([...labels].some((l) => l.startsWith("45+"))).toBe(true);
    expect([...labels].some((l) => l.startsWith("90+"))).toBe(true);
    labels = new Set();
  });
});

describe('match stats', () => {
  it('add up', () => {
    for (let k = 0; k < 4; k++) {
      const m = play({ home: TEAMS[k], away: TEAMS[k + 4], halfSeconds: 60, level: 1, humans: [], seed: k + 10 });
      const s = m.stats;
      expect(s.possessionPct(0) + s.possessionPct(1)).toBe(100);
      for (const side of [0, 1] as const) {
        const t = s.teams[side];
        expect(t.passes).toBeGreaterThan(0);
        expect(t.passesCompleted).toBeLessThanOrEqual(t.passes);
        expect(t.onTarget).toBeLessThanOrEqual(t.shots);
        expect(t.onTarget).toBeGreaterThanOrEqual(m.teams[side].score - s.goals.filter((g) => g.side === side && g.own).length);
        expect(s.goals.filter((g) => g.side === side).length).toBe(m.teams[side].score);
      }
    }
  });
});

describe('squads', () => {
  it('every club has eleven made-up players, nobody plays for two clubs', () => {
    const all = TEAMS.flatMap((t) => squadOf(t).map((p) => p.name));
    expect(all.length).toBe(TEAMS.length * 11);
    expect(new Set(all).size).toBe(all.length);
  });

  it('the same people, looking the same, turn out every match', () => {
    const a = new Match({ home: TEAMS[2], away: TEAMS[3], halfSeconds: 60, level: 1, humans: [], seed: 1 });
    const b = new Match({ home: TEAMS[3], away: TEAMS[2], halfSeconds: 60, level: 1, humans: [], seed: 99 });
    const look = (m: Match, name: string) => {
      const p = m.players.find((q) => q.name === name)!;
      return `${p.index} ${p.look.skin} ${p.look.hair}`;
    };
    for (const p of a.players) expect(look(b, p.name)).toBe(look(a, p.name));
  });
});

describe('practice', () => {
  it('is the home side against a lone keeper, with no clock, and the ball always comes back', () => {
    const d = makeDevice('kb1', 'KEYS', 'keyboard');
    const m = new Match({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 30, level: 1, humans: [{ device: d, side: 0 }], scheme: 'modern', practice: true, seed: 5 });
    expect(m.teams[1].players.length).toBe(1);
    expect(m.teams[1].keeper.isGK).toBe(true);
    const restarts: string[] = [];
    m.on((e) => {
      if (e.type === 'restart' && e.restart !== 'goalkick') restarts.push(e.team === m.teams[0] ? 'home' : 'away');
    });
    for (let i = 0; i < 60 * 300; i++) {
      masher(d, i, ['a', 'x', 'b', 'y', 'lb', 'rt']);
      m.step(STEP);
    }
    expect(m.phase).not.toBe('over');
    expect(m.half).toBe(1);
    expect(restarts.length).toBeGreaterThan(0);
    expect(restarts.every((r) => r === 'home')).toBe(true);
    for (const p of m.players) expect(Number.isFinite(p.x + p.y)).toBe(true);
  });
});
