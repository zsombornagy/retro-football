import { describe, expect, it } from 'vitest';
import { JOKES, LINES, MINUTE_CALLS } from '../src/game/audio/commentary/lines';
import { Decks } from '../src/game/audio/commentary/decks';

const KNOWN = ['player', 'other', 'team', 'opp', 'home', 'away', 'hs', 'as', 'lead', 'trail', 'shots', 'keeper', 'sponsor', 'slogan', 'added'];

describe('commentary lines', () => {
  it('only uses placeholders the commentators know how to fill', () => {
    const all = [...Object.values(LINES).flat(), ...Object.values(MINUTE_CALLS).flat(), ...JOKES];
    for (const s of all) {
      for (const [, name] of s.matchAll(/\{(\w+)\}/g)) expect(KNOWN, `${name} in "${s}"`).toContain(name);
    }
  });

  it('never tells the same joke twice in a match', () => {
    const d = new Decks();
    const told = new Set<string>();
    for (let i = 0; i < JOKES.length + 20; i++) {
      const j = d.draw('jokes', JOKES, undefined, false);
      if (!j) break;
      expect(told.has(j)).toBe(false);
      told.add(j);
    }
    expect(told.size).toBe(JOKES.length);
  });

  it('uses every line of a kind before repeating one', () => {
    const d = new Decks();
    const said = new Set<string>();
    for (let i = 0; i < LINES.goalReply.length; i++) said.add(d.draw('goalReply', LINES.goalReply)!);
    expect(said.size).toBe(LINES.goalReply.length);
  });

  it('has plenty to say', () => {
    expect(JOKES.length).toBeGreaterThanOrEqual(50);
    expect(Object.values(LINES).flat().length).toBeGreaterThan(250);
  });
});
