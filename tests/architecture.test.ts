import { describe, expect, it } from 'vitest';

/**
 * Keeps the layers honest. Each folder may only import from the folders listed:
 * the engine knows nothing about football, the simulation nothing about
 * drawing, sound or the browser, and only the app ties everything together.
 */
const ALLOWED: Record<string, string[]> = {
  engine: ['engine'],
  data: ['data', 'engine'],
  'game/sim': ['game/sim', 'game/ai', 'game/control', 'game/config', 'data', 'engine'],
  'game/ai': ['game/ai', 'game/sim', 'game/config', 'engine'],
  'game/control': ['game/control', 'game/sim', 'game/config', 'engine', 'data'],
  'game/render': ['game/render', 'game/sim', 'game/control', 'game/config', 'data', 'engine'],
  'game/audio': ['game/audio', 'game/sim', 'game/config', 'engine'],
  // The app also reads CHANGELOG.md, for the in-game "what's new" page.
  app: ['app', 'game', 'data', 'engine', 'CHANGELOG.md?raw'],
};

/** Simulation code must also not touch browser or audio APIs directly. */
const PURE = ['game/sim', 'game/ai', 'game/control'];
const BROWSER = /\b(document|window|navigator|localStorage|AudioContext|speechSynthesis|requestAnimationFrame|Math\.random)\b/;

/** Every source file's text, keyed by its path relative to src/ (e.g. "game/sim/match.ts"). */
const SOURCES = Object.fromEntries(
  Object.entries(import.meta.glob('../src/**/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>).map(([k, v]) => [k.replace('../src/', ''), v]),
);

/** Resolves a relative import against the importing file, both relative to src/. */
function resolve(from: string, spec: string): string {
  const parts = from.split('/').slice(0, -1);
  for (const seg of spec.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

function layerOf(rel: string): string | null {
  return Object.keys(ALLOWED).sort((a, b) => b.length - a.length).find((l) => rel.startsWith(`${l}/`)) ?? null;
}

describe('architecture', () => {
  it('finds the sources', () => expect(Object.keys(SOURCES).length).toBeGreaterThan(50));
  for (const [rel, code] of Object.entries(SOURCES)) {
    const layer = layerOf(rel);
    if (!layer) continue;
    it(`${rel} only imports from allowed layers`, () => {
      for (const [, spec] of code.matchAll(/from '(\.[^']+)'/g)) {
        const target = resolve(rel, spec);
        const ok = ALLOWED[layer].some((l) => target === l || target.startsWith(`${l}/`));
        expect(ok, `${rel} imports ${target}`).toBe(true);
      }
      if (PURE.includes(layer)) {
        const body = code.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        expect(BROWSER.exec(body)?.[0] ?? null, `${rel} uses a browser API`).toBeNull();
      }
    });
  }
});
