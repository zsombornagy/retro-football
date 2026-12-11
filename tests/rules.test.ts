import { describe, expect, it } from 'vitest';
import { CX, PEN_SPOT, PITCH_H, STEP } from '../src/game/config';
import { assignHuman } from '../src/game/control/switching';
import { commitFoul } from '../src/game/sim/fouls';
import type { MatchEvent } from '../src/game/sim/events';
import { startSlide } from '../src/game/sim/touches';
import { TEAMS } from '../src/data/teams';
import { hold, play, setupHuman, throwInToHome, waitForTaker } from './helpers';

describe('a ball out of play', () => {
  it('rolls on out, then is thrown back to the taker rather than jumping to the spot', () => {
    const { m } = setupHuman();
    m.ball.vx = -220; // going out at speed
    throwInToHome(m, 400);
    const r = m.restart!;
    expect(r.ballHome).toBe(false);
    expect(m.ball.x).toBeLessThan(0); // still off the pitch
    let rose = false;
    for (let i = 0; i < 200 && !r.ballHome; i++) {
      m.step(STEP);
      if (m.ball.z > 3) rose = true;
    }
    expect(r.ballHome).toBe(true);
    expect(rose).toBe(true); // it came back through the air
    waitForTaker(m);
    expect(m.restart!.ready).toBe(true);
    expect(m.ball.owner).toBe(m.restart!.taker);
  });
});

describe('fouls and cards', () => {
  /** An away player dribbling at (x, y) towards the home goal, with home player 3 sliding in from behind. */
  function slideFromBehind(seed: number, y = 440) {
    const { m, d } = setupHuman('modern', seed);
    const home = m.teams[0];
    const away = m.teams[1];
    const v = away.players[6];
    const p = home.players[3];
    for (const q of m.players) if (q !== v && q !== p) q.x = q.isGK ? q.x : 20;
    const dir = away.attackDir;
    v.x = CX;
    v.y = y;
    v.fx = 0;
    v.fy = dir;
    p.x = CX;
    p.y = y - dir * 14;
    p.fx = 0;
    p.fy = dir;
    m.ball.place(v.x, v.y + dir * 4);
    m.ball.owner = v;
    assignHuman(m.humans[0], home.players[8]);
    return { m, d, p, v, home, away };
  }

  it('a slide into a player without getting the ball is a free kick to the other side', () => {
    const { m, p, v, away } = slideFromBehind(1);
    const events: MatchEvent[] = [];
    m.on((e) => events.push(e));
    // Ball pushed away: the slide only meets the player.
    m.ball.owner = null;
    m.ball.place(v.x + 15, v.y);
    startSlide(m, p);
    for (let i = 0; i < 30 && m.phase === 'play'; i++) m.step(STEP);
    const foul = events.find((e) => e.type === 'foul');
    expect(foul).toBeTruthy();
    expect(m.restart?.type).toBe('freekick');
    expect(m.restart?.team).toBe(away);
    expect(v.state).toBe('down');
  });

  it('a foul in the box is a penalty, from the spot, taken by a forward', () => {
    const { m, p, v, home, away } = slideFromBehind(2);
    v.y = home.goalY === 0 ? 60 : PITCH_H - 60;
    commitFoul(m, p, v, true);
    const r = m.restart!;
    expect(r.type).toBe('penalty');
    expect(r.team).toBe(away);
    expect(r.x).toBe(CX);
    expect(r.y).toBe(home.goalY === 0 ? PEN_SPOT : PITCH_H - PEN_SPOT);
    expect(r.taker.role).toBe('FWD');
    // Everyone else waits outside the box.
    for (let i = 0; i < 240; i++) m.step(STEP);
    for (const q of m.players) {
      if (q === r.taker || q === home.keeper || m.phase !== 'restart') continue;
      expect(Math.abs(q.y - home.goalY)).toBeGreaterThan(120);
    }
  });

  it('a second yellow is a red: the player leaves and the team plays on with ten', () => {
    const { m, p, v, home } = slideFromBehind(3);
    const h = m.humans[0];
    assignHuman(h, p);
    p.booked = true;
    // Force a card: keep trying fouls until the referee books him (cards are a chance).
    for (let k = 0; k < 40 && home.players.includes(p); k++) {
      m.phase = 'play';
      m.restart = null;
      commitFoul(m, p, v, true);
      m.step(STEP);
    }
    expect(home.players.includes(p)).toBe(false);
    expect(home.players.length).toBe(10);
    expect(m.players.includes(p)).toBe(false);
    // The person was moved to someone else.
    expect(h.player).not.toBe(p);
    expect(h.player?.team).toBe(home);
    expect(m.stats.teams[0].red).toBe(1);
  });

  it('a person can take a free kick: aim and shoot', () => {
    const { m, d, p, v, away } = slideFromBehind(4);
    // Let the away side's free kick be taken by a person on the away side? Use home instead: swap roles.
    commitFoul(m, v, p, false);
    expect(m.restart?.type).toBe('freekick');
    expect(m.restart?.team).toBe(m.teams[0]);
    waitForTaker(m);
    expect(m.humans[0].player).toBe(m.restart!.taker);
    hold(d, { x: true });
    for (let i = 0; i < 10; i++) m.step(STEP);
    hold(d, {});
    m.step(STEP);
    expect(m.phase).toBe('play');
    expect(m.ball.speed).toBeGreaterThan(200);
    void away;
  });

  it('CPU matches have some fouls and the odd card, and stay sane', () => {
    let fouls = 0;
    let cards = 0;
    for (let k = 0; k < 6; k++) {
      const m = play({ home: TEAMS[k], away: TEAMS[(k + 2) % 8], halfSeconds: 120, level: 2, humans: [], seed: 100 + k });
      const [a, b] = m.stats.teams;
      fouls += a.fouls + b.fouls;
      cards += a.yellow + b.yellow + a.red + b.red;
      expect(m.phase).toBe('over');
      for (const t of m.teams) expect(t.players.length).toBeGreaterThanOrEqual(8);
    }
    expect(fouls / 6).toBeGreaterThan(1);
    expect(fouls / 6).toBeLessThan(15);
    expect(cards).toBeGreaterThan(0);
  });
});

describe('the referee', () => {
  it('follows play without getting in the way, and stays on the pitch', () => {
    const m = play({ home: TEAMS[0], away: TEAMS[1], halfSeconds: 30, level: 1, humans: [], seed: 9 }, (mm) => {
      const o = mm.official;
      expect(o.x).toBeGreaterThanOrEqual(0);
      expect(o.y).toBeGreaterThanOrEqual(0);
      expect(o.y).toBeLessThanOrEqual(PITCH_H);
    });
    expect(Number.isFinite(m.official.x)).toBe(true);
  });

  it('runs to a foul and holds the card up once he gets there', () => {
    const { m } = setupHuman('modern', 5);
    const [home, away] = m.teams;
    const v = home.players[6];
    const p = away.players[6];
    m.official.x = 40;
    m.official.y = 40;
    m.rng.chance = () => true; // a card, for certain
    const [fx, fy] = [v.x, v.y];
    commitFoul(m, p, v, true);
    expect(m.official.card).toBe('yellow');
    expect(m.official.showing).toBe(false); // still on his way
    let shown = false;
    for (let i = 0; i < 60 * 6 && !shown; i++) {
      m.step(STEP);
      shown = m.official.showing;
    }
    expect(shown).toBe(true);
    expect(Math.hypot(m.official.x - fx, m.official.y - fy)).toBeLessThan(40);
  });
});

describe('the standing tackle', () => {
  function facing(seed: number, gap: number) {
    const { m } = setupHuman('modern', seed);
    const [home, away] = m.teams;
    const p = home.players[6];
    const o = away.players[6];
    for (const q of m.players) if (q !== p && q !== o && !q.isGK) q.x = 20;
    assignHuman(m.humans[0], p);
    o.x = p.x = CX;
    p.y = 400;
    o.y = 400 + gap;
    p.fx = 0;
    p.fy = 1;
    o.fx = 0;
    o.fy = -1;
    m.ball.place(o.x, o.y - 4);
    m.ball.owner = o;
    return { m, p, o };
  }

  it('is a visible step in: a burst forward, then a moment to recover', async () => {
    const { standingTackle } = await import('../src/game/sim/touches');
    const { m, p } = facing(6, 200); // nobody in reach: a clean miss
    const events: MatchEvent[] = [];
    m.on((e) => events.push(e));
    const y0 = p.y;
    standingTackle(m, p, m.humans[0]);
    expect(p.state).toBe('lunge');
    let steps = 0;
    while (p.state === 'lunge' && steps < 120) {
      m.step(STEP);
      steps++;
    }
    expect(p.y - y0).toBeGreaterThan(20); // a real step, not a twitch
    expect(steps).toBeGreaterThan(15); // and it takes a moment
    expect(events.some((e) => e.type === 'whiff')).toBe(true);
  });

  it('reaching the ball either wins it or whiffs, once per lunge', async () => {
    const { standingTackle } = await import('../src/game/sim/touches');
    let won = 0;
    let missed = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { m, p } = facing(seed, 22);
      const events: MatchEvent[] = [];
      m.on((e) => events.push(e));
      standingTackle(m, p, m.humans[0]);
      for (let i = 0; i < 30 && p.state === 'lunge'; i++) m.step(STEP);
      if (events.some((e) => e.type === 'tackle' && e.player === p)) won++;
      else if (events.some((e) => e.type === 'whiff')) missed++;
      expect(events.filter((e) => e.type === 'whiff').length).toBeLessThanOrEqual(1);
    }
    expect(won).toBeGreaterThan(8);
    expect(missed).toBeGreaterThan(2);
  });
});
