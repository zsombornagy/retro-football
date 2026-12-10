import { expect } from 'vitest';
import { BUTTONS, setButtons, type Button, type Device } from '../src/engine/input';
import { STEP } from '../src/game/config';
import { makeDevice } from '../src/engine/input';
import type { SchemeId } from '../src/game/control/schemes';
import { assignHuman } from '../src/game/control/switching';
import { Match, type MatchConfig } from '../src/game/sim/match';
import type { Player } from '../src/game/sim/player';
import { TEAMS } from '../src/data/teams';

/** Plays a match to the end, calling onStep before every step. */
export function play(cfg: MatchConfig, onStep?: (m: Match, i: number) => void): Match {
  const m = new Match(cfg);
  for (let i = 0; i < 200_000 && m.phase !== 'over'; i++) {
    onStep?.(m, i);
    m.step(STEP);
  }
  return m;
}

export function assertSane(m: Match): void {
  for (const p of m.players) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  expect(Number.isFinite(m.ball.x) && Number.isFinite(m.ball.y) && Number.isFinite(m.ball.z)).toBe(true);
}

/** Sets which buttons are held for the next step; pressed/released follow from the previous state. */
export function hold(d: Device, held: Partial<Record<Button, boolean>>): void {
  const now = { ...Object.fromEntries(BUTTONS.map((b) => [b, false])), ...held } as Record<Button, boolean>;
  setButtons(d, now);
}

/** Presses a button for one step and releases it the next. */
export function tap(m: Match, d: Device, b: Button): void {
  hold(d, { [b]: true });
  m.step(STEP);
  hold(d, {});
  m.step(STEP);
}

/** A "player" who mashes buttons and waggles the stick at random. */
export function masher(d: Device, i: number, buttons: readonly Button[] = ['a', 'b']): void {
  if (i % 20 === 0) {
    const a = Math.random() * Math.PI * 2;
    d.x = Math.cos(a);
    d.y = Math.sin(a);
  }
  const now: Partial<Record<Button, boolean>> = {};
  for (const b of buttons) now[b] = Math.random() < (d.held[b] ? 0.85 : 0.04);
  hold(d, now);
  if (buttons.includes('rb') && i % 30 === 0) {
    d.rx = Math.random() < 0.2 ? Math.cos(i) : 0;
    d.ry = d.rx ? Math.sin(i) : 0;
  }
}

/** A match with one keyboard person on the home side and the clock frozen in open play. */
export function setupHuman(scheme: SchemeId = 'classic', seed?: number): { m: Match; d: Device } {
  const d = makeDevice('kb1', 'KEYS', 'keyboard');
  const m = new Match({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 600, level: 1, humans: [{ device: d, side: 0 }], scheme, seed });
  m.phase = 'play';
  m.restart = null;
  for (const p of m.players) p.locked = false;
  return { m, d };
}

/** Home player 6 on the ball in midfield, opponents moved out of the way. */
export function onBall(scheme: SchemeId = 'modern'): { m: Match; d: Device; p: Player } {
  const { m, d } = setupHuman(scheme);
  const p = m.teams[0].players[6];
  for (const o of m.teams[1].outfield) o.x = 10;
  p.x = 280;
  p.y = 380;
  assignHuman(m.humans[0], p);
  m.ball.place(p.x, p.y + 4);
  m.ball.owner = p;
  return { m, d, p };
}

/** Puts the ball over the left touchline, last touched by the away team: a home throw-in. */
export function throwInToHome(m: Match, y = 400): void {
  m.ball.owner = null;
  m.ball.lastTouch = m.teams[1].players[5];
  m.ball.x = -5;
  m.ball.y = m.ball.py = y;
  m.ball.px = 2;
  m.step(STEP);
}

/** Steps until the set-piece taker is on the spot. */
export function waitForTaker(m: Match): void {
  for (let i = 0; i < 300 && !m.restart!.ready; i++) m.step(STEP);
}
