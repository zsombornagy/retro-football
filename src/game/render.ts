import {
  BOX_DEPTH, BOX_HALF, CENTER_R, CROSSBAR, CX, CY, GOAL_DEPTH, GOAL_HALF, MARGIN,
  PEN_SPOT, PITCH_H, PITCH_W, SIX_DEPTH, SIX_HALF, VIEW_H, VIEW_W,
} from '../core/constants';
import { drawText, drawTextOutlined, textWidth } from '../core/font';
import { buttonNames } from '../core/input';
import { SPONSORS } from '../data/sponsors';
import { Effects } from './effects';
import type { Ball, Human, Player } from './entities';
import type { Match } from './match';
import { drawShadow, drawSprite, facingOf, getSprite, warmSprites, type Pose } from './sprites';

const LINE = '#eef7e6';
const GRASS_A: [number, number, number] = [78, 156, 62];
const GRASS_B: [number, number, number] = [90, 171, 71];
/** Inside this distance from the pitch it's grass; beyond it, the stands. */
const STAND = 34;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return [c, g];
}

/** Small deterministic random generator so the stadium looks the same every time. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const rgb = ([r, g, b]: readonly number[], d = 0) => `rgb(${r + d},${g + d},${b + d})`;

/** Grass, markings, boards and empty stands: everything except the crowd. */
function buildBase(): HTMLCanvasElement {
  const W = PITCH_W + MARGIN * 2;
  const H = PITCH_H + MARGIN * 2;
  const [c, g] = makeCanvas(W, H);
  const rnd = seeded(11);
  g.translate(MARGIN, MARGIN);

  // Stands: concrete terraces with rows of seats and aisles.
  g.fillStyle = '#232838';
  g.fillRect(-MARGIN, -MARGIN, W, H);
  for (let y = -MARGIN; y < PITCH_H + MARGIN; y += 4) {
    g.fillStyle = '#2b3145';
    g.fillRect(-MARGIN, y, W, 1);
  }
  for (let x = -MARGIN; x < PITCH_W + MARGIN; x += 4) {
    g.fillStyle = '#2b3145';
    g.fillRect(x, -MARGIN, 1, MARGIN - STAND);
    g.fillRect(x, PITCH_H + STAND, 1, MARGIN - STAND);
  }

  // Grass: mowing stripes one way, a fainter checker the other, plus speckles.
  const band = 40;
  for (let y = -STAND; y < PITCH_H + STAND; y += band) {
    for (let x = -STAND; x < PITCH_W + STAND; x += band) {
      const stripe = Math.floor((y + STAND) / band) % 2 ? GRASS_A : GRASS_B;
      const check = Math.floor((x + STAND) / band) % 2 ? 3 : -2;
      g.fillStyle = rgb(stripe, check);
      g.fillRect(x, y, Math.min(band, PITCH_W + STAND - x), Math.min(band, PITCH_H + STAND - y));
    }
  }
  for (let i = 0; i < 9000; i++) {
    const x = Math.floor(rnd() * (PITCH_W + STAND * 2)) - STAND;
    const y = Math.floor(rnd() * (PITCH_H + STAND * 2)) - STAND;
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,40,0,0.12)';
    g.fillRect(x, y, 1, 1);
  }

  // Worn patches where the players stand most: goalmouths and the centre spot.
  const wear = (cx: number, cy: number, rx: number, ry: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd());
      g.fillStyle = rnd() < 0.6 ? 'rgba(140,120,70,0.35)' : 'rgba(110,95,55,0.3)';
      g.fillRect(Math.round(cx + Math.cos(a) * rx * r), Math.round(cy + Math.sin(a) * ry * r), 1, 1);
    }
  };
  wear(CX, 10, 40, 14, 500);
  wear(CX, PITCH_H - 10, 40, 14, 500);
  wear(CX, PEN_SPOT, 10, 6, 60);
  wear(CX, PITCH_H - PEN_SPOT, 10, 6, 60);
  wear(CX, CY, 12, 8, 80);

  // Markings.
  g.fillStyle = LINE;
  const rect = (x: number, y: number, w: number, h: number) => {
    g.fillRect(x, y, w, 1);
    g.fillRect(x, y + h - 1, w, 1);
    g.fillRect(x, y, 1, h);
    g.fillRect(x + w - 1, y, 1, h);
  };
  const arc = (cx: number, cy: number, r: number, keep: (x: number, y: number) => boolean) => {
    const steps = Math.ceil(r * 8);
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a) * r);
      if (keep(x, y)) g.fillRect(x, y, 1, 1);
    }
  };
  rect(0, 0, PITCH_W, PITCH_H);
  g.fillRect(0, CY, PITCH_W, 1);
  arc(CX, CY, CENTER_R, () => true);
  g.fillRect(CX - 1, CY - 1, 3, 3);
  for (const top of [true, false]) {
    rect(CX - BOX_HALF, top ? 0 : PITCH_H - BOX_DEPTH, BOX_HALF * 2, BOX_DEPTH);
    rect(CX - SIX_HALF, top ? 0 : PITCH_H - SIX_DEPTH, SIX_HALF * 2, SIX_DEPTH);
    const spotY = top ? PEN_SPOT : PITCH_H - PEN_SPOT;
    g.fillRect(CX - 1, spotY - 1, 2, 2);
    arc(CX, spotY, 58, (_x, y) => (top ? y > BOX_DEPTH : y < PITCH_H - BOX_DEPTH));
  }
  for (const [cx, cy] of [[0, 0], [PITCH_W, 0], [0, PITCH_H], [PITCH_W, PITCH_H]]) {
    arc(cx, cy, 6, (x, y) => x >= 0 && x <= PITCH_W && y >= 0 && y <= PITCH_H);
    // Corner flag: a pole with a little flag on top.
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.fillRect(cx + 1, cy, 4, 1);
    g.fillStyle = '#ffffff';
    g.fillRect(cx, cy - 7, 1, 7);
    g.fillStyle = '#ffd23a';
    g.fillRect(cx + 1, cy - 7, 3, 2);
    g.fillStyle = LINE;
  }

  // Advertising boards between the grass and the stands, sold to made-up sponsors.
  const ads: Array<[string, string, string]> = SPONSORS.map((s) => [s.name, s.bg, s.fg]);
  const boards = (y: number, offset: number) => {
    for (let x = -STAND, i = offset; x < PITCH_W + STAND; x += 70, i++) {
      const [txt, bg, fg] = ads[i % ads.length];
      g.fillStyle = bg;
      g.fillRect(x, y, 70, 9);
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.fillRect(x, y, 70, 1);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.fillRect(x, y + 9, 70, 2);
      drawText(g, txt, x + 35, y + 2, fg, 1, 'center', null);
    }
  };
  boards(-STAND + 2, 0);
  boards(PITCH_H + STAND - 11, 3);
  for (let y = -STAND; y < PITCH_H + STAND; y += 60) {
    const col = ads[Math.floor(y / 60 + 3) % ads.length][1];
    g.fillStyle = col;
    g.fillRect(-STAND, y, 5, 60);
    g.fillRect(PITCH_W + STAND - 5, y, 5, 60);
  }
  return c;
}

const FAN_COLORS = ['#e04848', '#f0f0f0', '#4878e0', '#f0d048', '#48c070', '#d070d0', '#f09040', '#3a3a3a', '#6ec6ff'];
const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];

/** The base stadium plus a crowd. In the "cheer" frame half the fans jump up. */
function buildPitch(base: HTMLCanvasElement, cheer: boolean): HTMLCanvasElement {
  const [c, g] = makeCanvas(base.width, base.height);
  g.drawImage(base, 0, 0);
  g.translate(MARGIN, MARGIN);
  const rnd = seeded(7);
  for (let y = -MARGIN + 1; y < PITCH_H + MARGIN - 3; y += 4) {
    for (let x = -MARGIN + 1; x < PITCH_W + MARGIN - 2; x += 3) {
      const inside = x > -STAND - 2 && x < PITCH_W + STAND && y > -STAND - 3 && y < PITCH_H + STAND;
      const aisle = ((x + MARGIN) % 90) < 4;
      const r1 = rnd();
      const r2 = rnd();
      const r3 = rnd();
      if (inside || aisle || r1 < 0.22) continue;
      const jump = cheer && r3 < 0.5 ? -1 : 0;
      g.fillStyle = FAN_COLORS[Math.floor(r2 * FAN_COLORS.length)];
      g.fillRect(x, y + 1 + jump, 2, 2);
      g.fillStyle = SKIN[Math.floor(r3 * SKIN.length)];
      g.fillRect(x, y + jump, 2, 1);
      if (cheer && jump) {
        g.fillStyle = SKIN[Math.floor(r3 * SKIN.length)];
        g.fillRect(x + (r2 < 0.5 ? -1 : 2), y - 1, 1, 1);
      }
    }
  }
  return c;
}

/**
 * Goal frame and net. The pitch is seen from slightly south, so a goal's
 * height is drawn as an upward offset of CROSSBAR pixels.
 */
function buildGoal(top: boolean): HTMLCanvasElement {
  const w = GOAL_HALF * 2 + 6;
  const h = GOAL_DEPTH + CROSSBAR + 3;
  const [c, g] = makeCanvas(w, h);
  const x0 = 3; // local x of the left post
  const line = top ? h - 2 : CROSSBAR + 1; // local y of the goal line
  // Net: diagonal mesh, a little denser on the roof.
  for (let y = 0; y < h; y++) {
    for (let x = x0; x <= x0 + GOAL_HALF * 2; x++) {
      if ((x + y) % 3 === 0 || (x - y + 300) % 3 === 0) {
        g.fillStyle = 'rgba(255,255,255,0.42)';
        g.fillRect(x, y, 1, 1);
      }
    }
  }
  // Shade under the net and the back stanchions.
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(x0, top ? 0 : line + 1, GOAL_HALF * 2 + 1, GOAL_DEPTH);
  g.fillStyle = '#c8ccd4';
  g.fillRect(x0, top ? 0 : h - 1, 1, top ? h - CROSSBAR - 1 : 1);
  g.fillRect(x0 + GOAL_HALF * 2, top ? 0 : h - 1, 1, top ? h - CROSSBAR - 1 : 1);
  // Front frame: posts rise from the goal line, crossbar on top, with a dark edge.
  g.fillStyle = '#5a6070';
  g.fillRect(x0 - 2, line - CROSSBAR - 1, 4, CROSSBAR + 2);
  g.fillRect(x0 + GOAL_HALF * 2 - 1, line - CROSSBAR - 1, 4, CROSSBAR + 2);
  g.fillRect(x0 - 2, line - CROSSBAR - 1, GOAL_HALF * 2 + 5, 4);
  g.fillStyle = '#ffffff';
  g.fillRect(x0 - 1, line - CROSSBAR, 2, CROSSBAR + 1);
  g.fillRect(x0 + GOAL_HALF * 2, line - CROSSBAR, 2, CROSSBAR + 1);
  g.fillRect(x0 - 1, line - CROSSBAR, GOAL_HALF * 2 + 3, 2);
  return c;
}

function drawBall(g: CanvasRenderingContext2D, b: Ball, sx: number, sy: number): void {
  const z = Math.round(b.z);
  // The shadow shrinks and fades as the ball rises.
  const sw = z > 12 ? 2 : 3;
  g.fillStyle = `rgba(0,0,0,${z > 12 ? 0.22 : 0.35})`;
  g.fillRect(sx - 1, sy, sw, 1);
  const big = z > 14; // a touch bigger when high in the air, for depth
  const y = sy - 2 - z - (big ? 1 : 0);
  const s = big ? 4 : 3;
  g.fillStyle = '#1a1e28';
  g.fillRect(sx - 2, y, s + 2, s);
  g.fillRect(sx - 1, y - 1, s, s + 2);
  g.fillStyle = '#ffffff';
  g.fillRect(sx - 1, y, s, s);
  g.fillStyle = '#8a8f9a';
  const f = Math.floor(b.spin / 6) % 4;
  g.fillRect(sx - 1 + (f === 1 || f === 2 ? s - 1 : 0), y + (f >= 2 ? s - 1 : 0), 1, 1);
}

/** Pixels of a 15x7 ellipse, the pass-target ring. */
const RING: Array<[number, number]> = (() => {
  const pts = new Set<string>();
  for (let a = 0; a < Math.PI * 2; a += 0.05) pts.add(`${Math.round(Math.cos(a) * 7)},${Math.round(Math.sin(a) * 3)}`);
  return [...pts].map((k) => k.split(',').map(Number) as [number, number]);
})();

export class MatchRenderer {
  private base: HTMLCanvasElement;
  private pitches: [HTMLCanvasElement, HTMLCanvasElement];
  private goalTop: HTMLCanvasElement;
  private goalBottom: HTMLCanvasElement;
  private effects = new Effects();
  private current: Match | null = null;
  private t = 0;
  /** Show button reminders at the bottom of the screen. */
  hints = true;

  constructor() {
    this.base = buildBase();
    this.pitches = [buildPitch(this.base, false), buildPitch(this.base, true)];
    this.goalTop = buildGoal(true);
    this.goalBottom = buildGoal(false);
  }

  /** Draw the pitch with the camera centred on (cx, cy). Returns the top-left world offset. */
  drawPitch(g: CanvasRenderingContext2D, cx: number, cy: number, cheer = false): [number, number] {
    const ox = Math.round(cx - VIEW_W / 2);
    const oy = Math.round(cy - VIEW_H / 2);
    g.drawImage(this.pitches[cheer ? 1 : 0], ox + MARGIN, oy + MARGIN, VIEW_W, VIEW_H, 0, 0, VIEW_W, VIEW_H);
    return [ox, oy];
  }

  draw(g: CanvasRenderingContext2D, m: Match, dt: number): void {
    if (this.current !== m) {
      // New match: start with fresh effects.
      this.current = m;
      this.effects = new Effects();
      for (const p of m.players) warmSprites(p.team.kit, p.skin, p.hair, p.isGK);
    }
    this.t += dt;
    this.effects.update(m, dt);
    const [sx0, sy0] = this.effects.shake();
    const cheer = m.phase === 'goal' && Math.floor(this.t * 7) % 2 === 0;
    const [ox, oy] = this.drawPitch(g, m.camX + sx0, m.camY + sy0, cheer);

    // Painter's algorithm: sort everything by ground y.
    type Item = { y: number; draw: () => void };
    const items: Item[] = [];
    const onScreen = (x: number, y: number) => x - ox > -20 && x - ox < VIEW_W + 20 && y - oy > -30 && y - oy < VIEW_H + 30;
    for (const p of m.players) {
      if (onScreen(p.x, p.y)) items.push({ y: p.y, draw: () => this.drawPlayer(g, m, p, Math.round(p.x - ox), Math.round(p.y - oy)) });
    }
    const b = m.ball;
    items.push({ y: b.y, draw: () => drawBall(g, b, Math.round(b.x - ox), Math.round(b.y - oy)) });
    items.push({ y: -0.5, draw: () => g.drawImage(this.goalTop, CX - GOAL_HALF - 3 - ox, -GOAL_DEPTH - CROSSBAR - 1 - oy) });
    items.push({ y: PITCH_H + GOAL_DEPTH + 1, draw: () => g.drawImage(this.goalBottom, CX - GOAL_HALF - 3 - ox, PITCH_H - CROSSBAR - 1 - oy) });
    items.sort((a, c) => a.y - c.y);
    for (const it of items) it.draw();
    this.effects.drawWorld(g, ox, oy);

    this.drawMarkers(g, m, ox, oy);
    this.effects.drawScreen(g);
    this.drawHud(g, m);
  }

  private drawPlayer(g: CanvasRenderingContext2D, m: Match, p: Player, sx: number, sy: number): void {
    const kit = p.team.kit;
    let pose: Pose = 'run';
    let frame = 0;
    let lift = 0;
    let facing = facingOf(p.fx, p.fy);
    if (p.state === 'slide' || (p.state === 'down' && !p.isGK)) {
      pose = 'slide';
    } else if (p.state === 'dive' || p.state === 'down') {
      pose = 'dive';
      facing = p.fx < 0 ? 'left' : 'right';
      lift = p.state === 'dive' ? 4 : 0;
    } else if (p.holding && m.ball.owner === p) {
      pose = 'hold';
    } else if (m.phase === 'goal' && m.scorer === p.team) {
      pose = 'cheer';
      facing = 'front';
      frame = Math.floor(this.t * 6 + p.index) % 4;
    } else if (Math.hypot(p.vx, p.vy) > 10) {
      frame = Math.floor(p.anim * 2) % 4;
    }
    drawShadow(g, sx, sy, pose === 'slide' || pose === 'dive' ? 11 : 7);
    drawSprite(g, getSprite(kit, p.skin, p.hair, p.isGK, facing, pose, frame), sx, sy - lift);
  }

  private drawMarkers(g: CanvasRenderingContext2D, m: Match, ox: number, oy: number): void {
    // A teammate called over for a short set piece waves for the ball.
    const called = m.phase === 'restart' ? m.restart?.called : null;
    const bob5 = Math.floor(this.t * 5) % 2;
    if (called) {
      drawTextOutlined(g, 'HERE!', Math.round(called.x - ox), Math.round(called.y - oy) - 28 - bob5, '#ffe45a', '#10161e', 1, 'center');
    }
    // Teammates asked to make a run.
    for (const p of m.players) {
      if (p.runT > 0 && !p.human && m.ball.owner?.team === p.team && p.team.humans.length) {
        drawTextOutlined(g, 'RUN!', Math.round(p.x - ox), Math.round(p.y - oy) - 28 - bob5, '#ffe45a', '#10161e', 1, 'center');
      }
    }
    // Who a pass would go to right now: an outlined ellipse round their feet and a small arrow.
    for (const h of m.humans) {
      const q = m.phase === 'play' || m.phase === 'restart' ? m.previewPass(h) : null;
      if (!q) continue;
      const qx = Math.round(q.x - ox);
      const qy = Math.round(q.y - oy);
      for (const [color, dy] of [['#10161e', 1], [h.color, 0]] as const) {
        g.fillStyle = color;
        for (const [ex, ey] of RING) g.fillRect(qx + ex, qy + ey + dy, 1, 1);
      }
      const ay = qy - 30 - bob5;
      g.fillStyle = '#10161e';
      g.fillRect(qx - 3, ay - 1, 7, 4);
      g.fillStyle = h.color;
      g.fillRect(qx - 2, ay, 5, 1);
      g.fillRect(qx - 1, ay + 1, 3, 1);
      g.fillRect(qx, ay + 2, 1, 1);
    }
    for (const h of m.humans) {
      const p = h.player;
      if (!p) continue;
      const sx = Math.round(p.x - ox);
      const sy = Math.round(p.y - oy);
      const bob = Math.floor(this.t * 4) % 2;
      const ty = sy - 22 - bob;
      g.fillStyle = '#10161e';
      g.fillRect(sx - 4, ty - 1, 9, 2);
      g.fillRect(sx - 3, ty + 1, 7, 1);
      g.fillRect(sx - 2, ty + 2, 5, 1);
      g.fillRect(sx - 1, ty + 3, 3, 1);
      g.fillStyle = h.color;
      g.fillRect(sx - 3, ty, 7, 1);
      g.fillRect(sx - 2, ty + 1, 5, 1);
      g.fillRect(sx - 1, ty + 2, 3, 1);
      if (m.humans.length > 1) drawTextOutlined(g, String(h.num), sx + 5, ty - 3, h.color, '#10161e', 1);
      const r = m.restart;
      if (m.phase === 'restart' && r?.ready && r.taker === p && Math.floor(this.t * 3) % 2 === 0) {
        drawTextOutlined(g, 'KICK!', sx, ty - 9, '#ffffff', '#10161e', 1, 'center');
      }
      if (h.stamina < 0.98) {
        // Sprint energy under the player.
        g.fillStyle = '#10161e';
        g.fillRect(sx - 6, sy + 3, 13, 3);
        g.fillStyle = h.stamina > 0.3 ? '#5ad7ff' : '#ff6a4a';
        g.fillRect(sx - 5, sy + 4, Math.max(1, Math.round(h.stamina * 11)), 1);
      }
      if (h.charging) {
        const w = Math.round(Math.min(1, h.charge / 0.55) * 11);
        g.fillStyle = '#10161e';
        g.fillRect(sx - 7, sy - 18, 15, 4);
        g.fillStyle = '#3a4058';
        g.fillRect(sx - 6, sy - 17, 13, 2);
        g.fillStyle = w > 8 ? '#ff4040' : w > 4 ? '#ffb020' : '#ffff40';
        g.fillRect(sx - 6, sy - 17, w + 2, 2);
      }
    }
  }

  private drawHud(g: CanvasRenderingContext2D, m: Match): void {
    const [home, away] = m.teams;
    // Scoreboard: team colour tabs either side of the score.
    const text = `${home.data.short} ${home.score}-${away.score} ${away.data.short}`;
    const w = textWidth(text) + 22;
    g.fillStyle = '#10141f';
    g.fillRect(3, 3, w, 13);
    g.fillStyle = '#2c3350';
    g.fillRect(4, 4, w - 2, 1);
    g.fillStyle = home.kit.shirt;
    g.fillRect(5, 6, 4, 8);
    g.fillStyle = home.kit.shirt2;
    g.fillRect(5, 13, 4, 1);
    g.fillStyle = away.kit.shirt;
    g.fillRect(w - 5, 6, 4, 8);
    g.fillStyle = away.kit.shirt2;
    g.fillRect(w - 5, 13, 4, 1);
    drawText(g, text, 3 + w / 2, 7, '#ffffff', 1, 'center');

    // Clock with the half shown underneath.
    const clock = `${m.minute()}'`;
    const cw = Math.max(textWidth(clock), textWidth('2ND')) + 8;
    g.fillStyle = '#10141f';
    g.fillRect(VIEW_W - cw - 3, 3, cw, 19);
    g.fillStyle = '#2c3350';
    g.fillRect(VIEW_W - cw - 2, 4, cw - 2, 1);
    drawText(g, clock, VIEW_W - 7, 7, '#ffe45a', 1, 'right');
    drawText(g, m.half === 1 ? '1ST' : '2ND', VIEW_W - 7, 14, '#8a92aa', 1, 'right', null);

    this.drawRadar(g, m);
    // The ball carrier's name and shirt number, top middle.
    const o = m.ball.owner;
    if (o && (m.phase === 'play' || m.phase === 'restart') && m.bannerT <= 0) {
      const label = `${o.index + 1} ${o.name}`;
      const lw = textWidth(label) + 8;
      g.fillStyle = 'rgba(16,20,31,0.8)';
      g.fillRect(Math.round(VIEW_W / 2 - lw / 2), 3, lw, 9);
      g.fillStyle = o.team.kit.shirt;
      g.fillRect(Math.round(VIEW_W / 2 - lw / 2), 3, 2, 9);
      drawText(g, label, VIEW_W / 2 + 1, 5, '#ffffff', 1, 'center', null);
    }
    this.drawBanner(g, m);
    if (this.hints) this.drawHints(g, m);
  }

  /** What each person's buttons do right now, named after their own keys or pad. */
  private hintFor(m: Match, h: Human): string {
    const p = h.player;
    if (!p) return '';
    const n = buttonNames(h.device);
    const { kick, other } = n;
    const r = m.restart;
    if (m.scheme === 'modern') {
      if (m.phase === 'restart' && r?.taker === p && r.ready) {
        if (r.type === 'kickoff') return `${n.pass}: PASS TO START`;
        if (r.type === 'throwin') return `${n.pass}: SHORT  ${n.lob}: LONG THROW  ${n.sw}: CALL A MATE`;
        if (r.type === 'corner') return `${n.pass}: SHORT  ${n.lob}: CROSS  ${n.shoot}: HARD CROSS  ${n.sw}: CALL`;
        return '';
      }
      if (m.phase !== 'play') return '';
      if (m.ball.owner === p) return `${n.pass} PASS  ${n.shoot} SHOOT  ${n.lob} LOB  ${n.through} THROUGH  ${n.sw} RUN  ${n.sprint} SPRINT`;
      if (m.ball.receiver === p && !m.ball.owner) return `BALL COMING!  PRESS ${n.pass} OR ${n.shoot} FOR A FIRST-TIME KICK`;
      if (m.ball.owner && m.ball.owner.team === p.team) return `${n.sw}: CHANGE PLAYER  ${n.sprint}: SPRINT`;
      return `HOLD ${n.pass}: CHASE  ${n.lob}: TACKLE  ${n.shoot}: SLIDE  ${n.sw}: CHANGE  ${n.sprint}: SPRINT`;
    }
    if (m.phase === 'restart' && r?.taker === p && r.ready) {
      if (r.type === 'kickoff') return `TAP ${kick}: PASS TO START`;
      if (r.type === 'throwin') return `TAP ${kick}: SHORT THROW  HOLD: LONG  ${other}: CALL A MATE`;
      if (r.type === 'corner') return `TAP ${kick}: SHORT PASS  HOLD: CROSS  ${other}: CALL A MATE`;
      return '';
    }
    if (m.phase !== 'play') return '';
    if (m.ball.owner === p) return `TAP ${kick}: PASS  HOLD ${kick}: SHOOT  ${other}: HIGH BALL`;
    if (m.ball.receiver === p && !m.ball.owner) return 'BALL COMING TO YOU!';
    return `${kick}: SLIDE TACKLE  ${other}: CHANGE PLAYER`;
  }

  private drawHints(g: CanvasRenderingContext2D, m: Match): void {
    let y = VIEW_H - 10;
    const many = m.humans.length > 1;
    for (let i = m.humans.length - 1; i >= 0; i--) {
      const h = m.humans[i];
      const text = this.hintFor(m, h);
      if (!text) continue;
      const tag = many ? `P${h.num} ` : '';
      const w = textWidth(tag + text) + 6;
      g.fillStyle = 'rgba(16,20,31,0.78)';
      g.fillRect(3, y - 2, w, 9);
      g.fillStyle = h.color;
      g.fillRect(3, y - 2, 1, 9);
      if (tag) drawText(g, tag, 6, y, h.color, 1, 'left', null);
      drawText(g, text, 6 + textWidth(tag), y, '#ffffff', 1, 'left', null);
      y -= 10;
    }
  }

  private drawBanner(g: CanvasRenderingContext2D, m: Match): void {
    if (m.bannerT <= 0 || !m.banner) return;
    if (m.bannerBig) {
      // Drops in from above with a bounce, then flashes.
      const age = 3 - m.bannerT;
      const drop = age < 0.45 ? Math.round(-80 * Math.pow(1 - age / 0.45, 2) * Math.abs(Math.cos(age * 9))) : 0;
      const flash = Math.floor(this.t * 8) % 2 ? '#ffe45a' : '#ffffff';
      drawTextOutlined(g, m.banner, VIEW_W / 2, 62 + drop, flash, '#10161e', 6, 'center', '#c0392b');
      if (m.scorer && age > 0.4) {
        drawTextOutlined(g, m.scorer.data.name, VIEW_W / 2, 104, '#ffffff', '#10161e', 1, 'center');
      }
      return;
    }
    const w = textWidth(m.banner) + 24;
    const x = Math.round(VIEW_W / 2 - w / 2);
    g.fillStyle = 'rgba(16,20,31,0.85)';
    g.fillRect(x, 26, w, 15);
    g.fillStyle = '#ffe45a';
    g.fillRect(x, 26, w, 1);
    g.fillRect(x, 40, w, 1);
    drawText(g, m.banner, VIEW_W / 2, 31, '#ffffff', 1, 'center');
    if (m.phase === 'interval') {
      const s = m.sponsor;
      const line = `BROUGHT TO YOU BY ${s.name}`;
      const sw = textWidth(line) + 12;
      g.fillStyle = s.bg;
      g.fillRect(Math.round(VIEW_W / 2 - sw / 2), 44, sw, 11);
      drawText(g, line, VIEW_W / 2, 47, s.fg, 1, 'center', null);
    }
  }

  private drawRadar(g: CanvasRenderingContext2D, m: Match): void {
    const w = 36;
    const h = 56;
    const x0 = VIEW_W - w - 4;
    const y0 = VIEW_H - h - 4;
    const sx = w / PITCH_W;
    const sy = h / PITCH_H;
    g.fillStyle = '#10141f';
    g.fillRect(x0 - 1, y0 - 1, w + 2, h + 2);
    g.fillStyle = 'rgba(40,90,40,0.85)';
    g.fillRect(x0, y0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(x0, y0 + h / 2, w, 1);
    g.fillRect(x0 + w / 2 - 5, y0, 11, 4);
    g.fillRect(x0 + w / 2 - 5, y0 + h - 4, 11, 4);
    g.fillStyle = 'rgba(40,90,40,0.85)';
    g.fillRect(x0 + w / 2 - 4, y0, 9, 3);
    g.fillRect(x0 + w / 2 - 4, y0 + h - 3, 9, 3);
    for (const p of m.players) {
      g.fillStyle = p.human ? p.human.color : p.team.kit.shirt;
      const s = p.human ? 2 : 1;
      g.fillRect(Math.round(x0 + p.x * sx), Math.round(y0 + p.y * sy), s, s);
    }
    if (Math.floor(this.t * 6) % 2) {
      g.fillStyle = '#ffffff';
      g.fillRect(Math.round(x0 + m.ball.x * sx), Math.round(y0 + m.ball.y * sy), 1, 1);
    }
  }
}
