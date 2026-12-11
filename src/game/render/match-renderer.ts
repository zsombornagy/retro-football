import { CX, GOAL_DEPTH, GOAL_HALF, CROSSBAR, PITCH_H, VIEW_H, VIEW_W } from '../config';
import type { Match } from '../sim/match';
import { drawBall, drawBallShadow, drawOfficial, drawOfficialShadow, drawPlayer, drawPlayerShadow } from './actors';
import { Banner } from './banner';
import { Camera } from './camera';
import { Effects } from './effects';
import { drawCarrier, drawHints, drawRadar, drawScoreboard, type ButtonLabeler } from './hud';
import { drawMarkers } from './markers';
import { warmSprites } from './sprites';
import { Stadium } from './stadium';

/**
 * Draws a match, one frame at a time, as a fixed sequence of passes:
 *
 *   1. stadium   copy the visible part of the pre-rendered ground
 *   2. crowd     (the same copy, from the version with fans in the stands)
 *   3. shadows   every player's and the ball's shadow, flat on the grass
 *   4. actors    players, ball and goals, sorted by y (painter's algorithm)
 *   5. effects   particles, ball trail, net ripple, in the world
 *   6. markers   control arrows, pass ring, power bars, shout-outs
 *   7. confetti  screen-space celebration
 *   8. hud       scoreboard, clock, ball carrier, radar, banner, hints
 *
 * Each pass can be switched off (`layers`), which is handy for debugging and
 * is how the README's render-pass pictures are made.
 */

export const LAYERS = ['stadium', 'crowd', 'shadows', 'actors', 'effects', 'markers', 'confetti', 'hud'] as const;
export type Layer = (typeof LAYERS)[number];

export class MatchRenderer {
  readonly stadium = new Stadium();
  readonly camera = new Camera();
  /** Passes to draw. */
  readonly layers = new Set<Layer>(LAYERS);
  /** Show the button hint bar. */
  hints = true;
  /** Names a button on a device, for the hints. Set by the app, which owns the input. */
  label: ButtonLabeler = (_d, b) => b.toUpperCase();
  private effects = new Effects();
  private banner = new Banner();
  private current: Match | null = null;
  private unsubscribe: (() => void) | null = null;
  private time = 0;
  /** Seconds left showing each person which way they attack. */
  private attackHint = 0;

  /** Starts drawing a new match: fresh effects, listening to its events, sprites built up front. */
  attach(m: Match): void {
    if (this.current === m) return;
    this.unsubscribe?.();
    this.current = m;
    this.effects = new Effects();
    this.banner = new Banner();
    this.attackHint = 0;
    this.unsubscribe = m.on((e) => {
      this.effects.onEvent(e);
      this.banner.onEvent(m, e);
      if (e.type === 'kickoff') this.attackHint = 3.5;
    });
    this.camera.snap(m.ball);
    for (const p of m.players) warmSprites(p.team.kit, p.look, p.isGK);
  }

  /** A slowly drifting view of the empty stadium, behind the menus. */
  drawBackdrop(g: CanvasRenderingContext2D, cx: number, cy: number): void {
    this.stadium.draw(g, Math.round(cx - VIEW_W / 2), Math.round(cy - VIEW_H / 2));
  }

  draw(g: CanvasRenderingContext2D, m: Match, dt: number): void {
    this.attach(m);
    const on = (l: Layer) => this.layers.has(l);
    this.time += dt;
    // Shown while waiting for a kick-off, and for a moment after it.
    if (m.phase === 'restart' && m.restart?.type === 'kickoff') this.attackHint = Math.max(this.attackHint, 2);
    this.attackHint -= dt;
    this.effects.update(m, dt);
    this.banner.update(dt);
    this.camera.follow(m.ball, dt);
    const [ox, oy] = this.camera.origin(...this.effects.shake());

    // 1-2. The stadium, with the crowd jumping while a goal is celebrated.
    if (on('stadium')) {
      const cheer = m.phase === 'goal' && Math.floor(this.time * 7) % 2 === 0;
      this.stadium.draw(g, ox, oy, { crowd: on('crowd'), cheer });
    } else {
      g.fillStyle = '#000';
      g.fillRect(0, 0, VIEW_W, VIEW_H);
    }

    const onScreen = (x: number, y: number) => x - ox > -20 && x - ox < VIEW_W + 20 && y - oy > -30 && y - oy < VIEW_H + 30;
    const visible = m.players.filter((p) => onScreen(p.x, p.y));
    const b = m.ball;
    const bx = Math.round(b.x - ox);
    const by = Math.round(b.y - oy);
    const ref = m.cfg.practice ? null : m.official;
    const refOn = !!ref && onScreen(ref.x, ref.y);
    const rx = ref ? Math.round(ref.x - ox) : 0;
    const ry = ref ? Math.round(ref.y - oy) : 0;

    // 3. Shadows.
    if (on('shadows')) {
      for (const p of visible) drawPlayerShadow(g, p, Math.round(p.x - ox), Math.round(p.y - oy));
      if (refOn) drawOfficialShadow(g, rx, ry);
      drawBallShadow(g, b, bx, by);
    }

    // 4. Painter's algorithm: whatever stands lower on the screen is nearer, so draw it later.
    if (on('actors')) {
      const items: Array<{ y: number; draw: () => void }> = visible.map((p) => ({
        y: p.y,
        draw: () => drawPlayer(g, m, p, Math.round(p.x - ox), Math.round(p.y - oy), this.time),
      }));
      items.push({ y: b.y, draw: () => drawBall(g, b, bx, by) });
      if (ref && refOn) items.push({ y: ref.y, draw: () => drawOfficial(g, ref, rx, ry) });
      // The top goal sits behind everything on the pitch; the bottom goal's frame is in front.
      const st = this.stadium;
      items.push({ y: -0.5, draw: () => g.drawImage(st.goalTop, CX - GOAL_HALF - 3 - ox, -GOAL_DEPTH - CROSSBAR - 1 - oy) });
      items.push({ y: PITCH_H + GOAL_DEPTH + 1, draw: () => g.drawImage(st.goalBottom, CX - GOAL_HALF - 3 - ox, PITCH_H - CROSSBAR - 1 - oy) });
      items.sort((a, c) => a.y - c.y);
      for (const it of items) it.draw();
    }

    // 5-7.
    if (on('effects')) this.effects.drawWorld(g, ox, oy);
    if (on('markers')) drawMarkers(g, m, ox, oy, this.time, this.label, this.attackHint);
    if (on('confetti')) this.effects.drawScreen(g);

    // 8. HUD.
    if (on('hud')) {
      drawScoreboard(g, m);
      drawRadar(g, m, this.time);
      if (!this.banner.showing) drawCarrier(g, m);
      this.banner.draw(g, m, this.time);
      if (this.hints) drawHints(g, m, this.label);
    }
  }
}
