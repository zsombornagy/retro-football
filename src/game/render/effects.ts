import { Rng } from '../../engine/rng';
import { CROSSBAR, CX, GOAL_DEPTH, GOAL_HALF, MARGIN, PITCH_H, PITCH_W, VIEW_H, VIEW_W } from '../config';
import type { MatchEvent } from '../sim/events';
import type { Match } from '../sim/match';

/** Effects have their own random numbers, so they never change how a match plays out. */
const fxRng = new Rng();
const rand = (lo: number, hi: number) => fxRng.range(lo, hi);
const pick = <T>(a: readonly T[]) => fxRng.pick(a);

/**
 * Purely visual effects: particles, ball trail, net ripple, confetti, camera
 * flashes and screen shake. They react to the match's events (onEvent) and to
 * its state each frame (update), but never affect the game.
 */

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  color: string;
  size: number;
  gravity: number;
}

const GRASS = ['#3f8a32', '#6cbf52', '#82c95f', '#5a3f22'];
const DUST = ['#9c8a5a', '#b8a774', '#7d6e45'];
const MAX_PARTICLES = 260;

export class Effects {
  private world: Particle[] = [];
  private confetti: Particle[] = [];
  private trail: Array<{ x: number; y: number; z: number }> = [];
  private ripple: { x: number; y: number; t: number } | null = null;
  private shakeT = 0;
  private shakeAmp = 0;

  update(m: Match, dt: number): void {
    if (dt === 0) return;

    for (const p of m.players) {
      if (p.state === 'lunge' && Math.hypot(p.vx, p.vy) > 120 && fxRng.chance(0.6)) {
        this.spawn(p.x - p.fx * 3, p.y - p.fy * 2, 0, rand(-20, 20), rand(-20, 20), rand(10, 30), 0.3, pick(DUST), 1);
      }
      if (p.state === 'slide' && fxRng.chance(0.7)) {
        this.spawn(p.x - p.fx * 4, p.y - p.fy * 3, 0, rand(-25, 25), rand(-25, 25), rand(10, 40), 0.4, pick(DUST), 1);
      }
    }

    // Ball trail for hard-hit balls.
    const b = m.ball;
    if (!b.owner && Math.hypot(b.vx, b.vy) > 300) {
      this.trail.push({ x: b.x, y: b.y, z: b.z });
      if (this.trail.length > 5) this.trail.shift();
    } else if (this.trail.length) {
      this.trail.shift();
    }

    // Camera flashes in the stands while a goal is celebrated.
    if (m.phase === 'goal' && fxRng.chance(0.6)) {
      const side = fxRng.next();
      const x = side < 0.5 ? rand(-MARGIN, PITCH_W + MARGIN) : side < 0.75 ? rand(-MARGIN, -34) : rand(PITCH_W + 34, PITCH_W + MARGIN);
      const y = side < 0.25 ? rand(-MARGIN, -34) : side < 0.5 ? rand(PITCH_H + 34, PITCH_H + MARGIN) : rand(0, PITCH_H);
      this.spawn(x, y, 0, 0, 0, 0, 0.09, '#ffffff', 2, 0);
    }

    for (const list of [this.world, this.confetti]) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life -= dt;
        if (p.life <= 0) {
          list.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vz -= p.gravity * dt;
        if (p.z < 0) {
          p.z = 0;
          p.vz = 0;
          p.vx *= 0.8;
          p.vy *= 0.8;
        }
      }
    }
    // Confetti sways as it falls.
    for (const c of this.confetti) c.vx = Math.sin((c.life + c.size) * 6) * 18;

    if (this.ripple) {
      this.ripple.t += dt;
      if (this.ripple.t > 0.7) this.ripple = null;
    }
    this.shakeT = Math.max(0, this.shakeT - dt);
  }

  /** Random camera offset while the screen is shaking. */
  shake(): [number, number] {
    if (this.shakeT <= 0) return [0, 0];
    const a = Math.ceil(this.shakeAmp * Math.min(1, this.shakeT * 4));
    return [Math.round(rand(-a, a)), Math.round(rand(-a, a))];
  }

  private startShake(t: number, amp: number): void {
    this.shakeAmp = this.shakeT > 0 ? Math.max(this.shakeAmp, amp) : amp;
    this.shakeT = Math.max(this.shakeT, t);
  }

  onEvent(e: MatchEvent): void {
    switch (e.type) {
      case 'kick': {
        const n = e.speed > 350 ? 7 : 3;
        for (let i = 0; i < n; i++) this.spawn(e.x, e.y, 1, rand(-40, 40), rand(-40, 40), rand(30, 90), rand(0.25, 0.5), pick(GRASS), 1);
        break;
      }
      case 'tackle':
        for (let i = 0; i < 8; i++) this.spawn(e.x, e.y, 1, rand(-50, 50), rand(-50, 50), rand(20, 60), 0.45, pick(DUST), 1);
        break;
      case 'whiff':
        // A little kicked-up turf where the foot missed.
        for (let i = 0; i < 4; i++) this.spawn(e.x, e.y, 0, rand(-30, 30), rand(-30, 30), rand(20, 50), 0.35, pick(GRASS), 1);
        break;
      case 'bounce':
        if (e.speed > 200) for (let i = 0; i < 2; i++) this.spawn(e.x, e.y, 0, rand(-30, 30), rand(-30, 30), rand(20, 50), 0.3, pick(GRASS), 1);
        break;
      case 'post':
        this.startShake(0.25, 2);
        for (let i = 0; i < 6; i++) this.spawn(e.x, e.y, CROSSBAR / 2, rand(-60, 60), rand(-30, 30), rand(-40, 60), 0.3, '#ffffff', 1, 100);
        break;
      case 'save':
        if (e.speed > 250) for (let i = 0; i < 5; i++) this.spawn(e.x, e.y, 6, rand(-50, 50), rand(-50, 50), rand(0, 60), 0.3, '#ffffff', 1, 100);
        break;
      case 'goal': {
        this.startShake(0.5, 3);
        this.ripple = { x: e.x, y: e.y, t: 0 };
        const kit = e.team.kit;
        const colors = [kit.shirt, kit.shirt2, kit.shorts, '#ffffff', '#ffe45a'];
        for (let i = 0; i < 140; i++) {
          this.confetti.push({
            x: rand(0, VIEW_W), y: rand(-VIEW_H * 0.6, VIEW_H * 0.15), z: 0, vx: 0, vy: rand(45, 95), vz: 0,
            life: rand(2.5, 4), max: 4, color: pick(colors), size: fxRng.chance(0.3) ? 2 : 1, gravity: 0,
          });
        }
        break;
      }
    }
  }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, color: string, size: number, gravity = 300): void {
    if (this.world.length >= MAX_PARTICLES) return;
    this.world.push({ x, y, z, vx, vy, vz, life, max: life, color, size, gravity });
  }

  /** Effects that live in the world (scroll with the camera). Drawn over the players. */
  drawWorld(g: CanvasRenderingContext2D, ox: number, oy: number): void {
    this.trail.forEach((t, i) => {
      g.fillStyle = `rgba(255,255,255,${0.12 + i * 0.08})`;
      g.fillRect(Math.round(t.x - ox) - 1, Math.round(t.y - t.z - oy) - 2, 2, 2);
    });
    for (const p of this.world) {
      g.globalAlpha = Math.min(1, (p.life / p.max) * 2);
      g.fillStyle = p.color;
      g.fillRect(Math.round(p.x - ox), Math.round(p.y - p.z - oy), p.size, p.size);
    }
    g.globalAlpha = 1;
    if (this.ripple) this.drawRipple(g, ox, oy);
  }

  /** Rings spreading across the net where the ball went in. */
  private drawRipple(g: CanvasRenderingContext2D, ox: number, oy: number): void {
    const r = this.ripple!;
    const top = r.y < PITCH_H / 2;
    const y0 = top ? -GOAL_DEPTH - CROSSBAR : PITCH_H - CROSSBAR;
    const y1 = top ? 0 : PITCH_H + GOAL_DEPTH;
    const cy = top ? -CROSSBAR / 2 - 4 : PITCH_H - 2;
    g.fillStyle = `rgba(255,255,255,${0.8 * (1 - r.t / 0.7)})`;
    for (const rad of [r.t * 50, r.t * 30]) {
      const steps = Math.max(8, Math.round(rad * 4));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const x = r.x + Math.cos(a) * rad;
        const y = cy + Math.sin(a) * rad * 0.6;
        if (Math.abs(x - CX) > GOAL_HALF || y < y0 || y > y1) continue;
        g.fillRect(Math.round(x - ox), Math.round(y - oy), 1, 1);
      }
    }
  }

  /** Effects fixed to the screen (confetti). */
  drawScreen(g: CanvasRenderingContext2D): void {
    for (const c of this.confetti) {
      g.fillStyle = c.color;
      g.fillRect(Math.round(c.x), Math.round(c.y), c.size, c.size + (Math.floor(c.life * 10) % 2));
    }
  }
}
