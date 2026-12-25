import { describe, expect, it } from 'vitest';
import { TEAMS } from '../src/data/teams';
import { play } from './helpers';

/**
 * Balance guardrails: the numbers the CPU levels were tuned to (see the
 * README's balance table, from `npm run docs:charts`), checked loosely so a
 * tuning change that breaks the feel of the game fails CI.
 */
const MATCHES = 8;

function measure(level: number) {
  let goals = 0;
  let shots = 0;
  let fouls = 0;
  for (let k = 0; k < MATCHES; k++) {
    const m = play({ home: TEAMS[k % 8], away: TEAMS[(k + 3) % 8], halfSeconds: 120, level, humans: [], seed: 5000 + 100 * level + k });
    goals += m.teams[0].score + m.teams[1].score;
    for (const s of m.stats.teams) {
      shots += s.shots;
      fouls += s.fouls;
    }
  }
  return { goals: goals / MATCHES, shots: shots / MATCHES, fouls: fouls / MATCHES };
}

describe('balance', () => {
  const easy = measure(0);
  const hard = measure(2);

  it('harder CPU levels defend better: fewer shots and goals', () => {
    expect(easy.shots).toBeGreaterThan(hard.shots * 1.4);
    expect(easy.goals).toBeGreaterThan(hard.goals);
  });

  it('every level plays like football: some goals, plenty of shots, not a shooting gallery', () => {
    for (const l of [easy, hard]) {
      expect(l.goals).toBeGreaterThan(0.8);
      expect(l.goals).toBeLessThan(8);
      expect(l.shots).toBeGreaterThan(4);
      expect(l.shots).toBeLessThan(35);
      expect(l.fouls).toBeLessThan(15);
    }
  });
});
