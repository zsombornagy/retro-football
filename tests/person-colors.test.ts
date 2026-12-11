import { describe, expect, it } from 'vitest';
import { colorDistance } from '../src/engine/canvas';
import { awayKit, homeKit, TEAMS } from '../src/data/teams';
import { personColors, teamMarkerColor } from '../src/game/sim/person-colors';

describe('person marker colours', () => {
  it('match the team shirt when each person has their own team', () => {
    for (let i = 0; i < TEAMS.length; i++) {
      const hk = homeKit(TEAMS[i]);
      const ak = awayKit(TEAMS[(i + 1) % TEAMS.length], hk);
      const [a, b] = personColors([0, 1], [hk, ak]);
      expect(a).toBe(teamMarkerColor(hk));
      expect(b).toBe(teamMarkerColor(ak));
    }
  });

  it('a dark shirt uses its brighter second colour', () => {
    const thunder = homeKit(TEAMS.find((t) => t.short === 'THV')!);
    expect(teamMarkerColor(thunder)).toBe(thunder.shirt2);
  });

  it('teammates get clearly different colours, unlike either kit', () => {
    for (let i = 0; i < TEAMS.length; i++) {
      const hk = homeKit(TEAMS[i]);
      const ak = awayKit(TEAMS[(i + 3) % TEAMS.length], hk);
      const [p1, p2, p3] = personColors([0, 0, 1], [hk, ak]);
      expect(p1).toBe(teamMarkerColor(hk));
      expect(colorDistance(p1, p2)).toBeGreaterThan(120);
      expect(colorDistance(p2, hk.shirt)).toBeGreaterThan(120);
      expect(colorDistance(p2, ak.shirt)).toBeGreaterThan(120);
      expect(colorDistance(p2, p3)).toBeGreaterThan(100);
    }
  });
});
