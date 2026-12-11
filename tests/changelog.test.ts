import { describe, expect, it } from 'vitest';
import pkg from '../package.json?raw';
import { CHAR_W } from '../src/engine/font';
import { LATEST, RELEASES, parseChangelog, wrap } from '../src/app/changelog';

describe('the in-game changelog', () => {
  it('reads every version from CHANGELOG.md, newest first, matching package.json', () => {
    const { version } = JSON.parse(pkg) as { version: string };
    expect(LATEST).toBe(version);
    expect(RELEASES.length).toBeGreaterThan(5);
    for (const r of RELEASES) expect(r.items.length).toBeGreaterThan(0);
  });

  it('joins wrapped bullets and strips markdown', () => {
    const [r] = parseChangelog('# Changelog\n\nIntro.\n\n## 1.2.0 (2026-01-01)\n\n- **Bold** thing that\n  goes on — here.\n- [Link](x.md) `code`\n');
    expect(r).toEqual({ version: '1.2.0', date: '2026-01-01', items: ['Bold thing that goes on - here.', 'Link code'] });
  });

  it('only uses characters the pixel font can draw, and wraps to fit', () => {
    for (const r of RELEASES) {
      for (const item of r.items) {
        expect(item).toMatch(/^[A-Za-z0-9 \-:.!?'/<>+,()*=%]*$/);
        for (const line of wrap(item, 280)) expect(line.length * CHAR_W).toBeLessThanOrEqual(280);
      }
    }
  });
});
