import {
  BOX_DEPTH, BOX_HALF, CENTER_R, CROSSBAR, CX, CY, GOAL_DEPTH, GOAL_HALF, MARGIN,
  PEN_SPOT, PITCH_H, PITCH_W, SIX_DEPTH, SIX_HALF, VIEW_H, VIEW_W,
} from '../core/constants';
import { drawText } from '../core/font';
import type { Kit } from '../data/teams';
import type { Ball, Player } from './entities';
import type { Match } from './match';

const LINE = '#e9f5e1';
const GRASS_A = '#4f9e3f';
const GRASS_B = '#5aab47';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return [c, g];
}

/** Small deterministic random generator so the crowd looks the same every time. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Pre-renders the static pitch, stands and advertising boards once. */
function buildPitch(): HTMLCanvasElement {
  const W = PITCH_W + MARGIN * 2;
  const H = PITCH_H + MARGIN * 2;
  const [c, g] = makeCanvas(W, H);
  const rnd = seeded(7);
  g.translate(MARGIN, MARGIN);

  // Stands with a pixel crowd.
  g.fillStyle = '#20263a';
  g.fillRect(-MARGIN, -MARGIN, W, H);
  const crowd = ['#e04848', '#f0f0f0', '#4878e0', '#f0d048', '#48c070', '#d070d0', '#f09040', '#303030'];
  for (let y = -MARGIN; y < PITCH_H + MARGIN; y += 3) {
    for (let x = -MARGIN; x < PITCH_W + MARGIN; x += 3) {
      const inside = x > -30 && x < PITCH_W + 30 && y > -30 && y < PITCH_H + 30;
      if (inside || rnd() < 0.25) continue;
      g.fillStyle = crowd[Math.floor(rnd() * crowd.length)];
      g.fillRect(x, y, 2, 2);
    }
  }

  // Grass with mowing stripes.
  const band = 40;
  for (let y = -30; y < PITCH_H + 30; y += band) {
    g.fillStyle = Math.floor((y + 30) / band) % 2 ? GRASS_A : GRASS_B;
    g.fillRect(-30, y, PITCH_W + 60, Math.min(band, PITCH_H + 30 - y));
  }

  // Advertising boards.
  const ads = [
    ['PIXEL PITCH', '#d83a3a'], ['PLAY FAIR', '#2a5ad8'], ['HAVE FUN', '#e8a81a'],
    ['RETRO KICKS', '#2e9e4a'], ['GOAL!', '#7a3ad8'], ['8-BIT FC', '#1a1a1a'],
  ];
  const boards = (y: number) => {
    let i = 0;
    for (let x = -30; x < PITCH_W + 30; x += 70, i++) {
      const [txt, col] = ads[i % ads.length];
      g.fillStyle = col;
      g.fillRect(x, y, 70, 9);
      drawText(g, txt, x + 35, y + 2, '#ffffff', 1, 'center', null);
    }
  };
  boards(-30);
  boards(PITCH_H + 21);
  for (let y = -30; y < PITCH_H + 30; y += 60) {
    g.fillStyle = ads[Math.floor(y / 60 + 3) % ads.length][1];
    g.fillRect(-30, y, 5, 60);
    g.fillRect(PITCH_W + 25, y, 5, 60);
  }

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
    const y0 = top ? 0 : PITCH_H - BOX_DEPTH;
    rect(CX - BOX_HALF, y0, BOX_HALF * 2, BOX_DEPTH);
    rect(CX - SIX_HALF, top ? 0 : PITCH_H - SIX_DEPTH, SIX_HALF * 2, SIX_DEPTH);
    const spotY = top ? PEN_SPOT : PITCH_H - PEN_SPOT;
    g.fillRect(CX - 1, spotY - 1, 2, 2);
    arc(CX, spotY, 58, (_x, y) => (top ? y > BOX_DEPTH : y < PITCH_H - BOX_DEPTH));
  }
  for (const [cx, cy] of [[0, 0], [PITCH_W, 0], [0, PITCH_H], [PITCH_W, PITCH_H]]) {
    arc(cx, cy, 6, (x, y) => x >= 0 && x <= PITCH_W && y >= 0 && y <= PITCH_H);
  }
  return c;
}

/**
 * Goal frame and net. The pitch is seen from slightly south, so a goal's
 * height is drawn as an upward offset of CROSSBAR pixels.
 */
function buildGoal(top: boolean): HTMLCanvasElement {
  const w = GOAL_HALF * 2 + 4;
  const h = GOAL_DEPTH + CROSSBAR + 2;
  const [c, g] = makeCanvas(w, h);
  const x0 = 2; // local x of the left post
  // Local y of the ground goal line.
  const line = top ? h - 1 : CROSSBAR;
  // Net mesh fills the whole box: roof, back and sides.
  for (let y = 0; y < h; y++) {
    for (let x = x0; x <= x0 + GOAL_HALF * 2; x++) {
      if ((x + y) % 3 === 0 || (x - y + 300) % 3 === 0) {
        g.fillStyle = 'rgba(255,255,255,0.45)';
        g.fillRect(x, y, 1, 1);
      }
    }
  }
  g.fillStyle = 'rgba(0,0,0,0.25)';
  if (top) g.fillRect(x0, 0, GOAL_HALF * 2 + 1, 1);
  else g.fillRect(x0, h - 1, GOAL_HALF * 2 + 1, 1);
  // Front frame: posts rise from the goal line, crossbar on top.
  g.fillStyle = '#ffffff';
  g.fillRect(x0 - 1, line - CROSSBAR, 2, CROSSBAR + 1);
  g.fillRect(x0 + GOAL_HALF * 2, line - CROSSBAR, 2, CROSSBAR + 1);
  g.fillRect(x0 - 1, line - CROSSBAR, GOAL_HALF * 2 + 3, 2);
  return c;
}

function drawShirt(g: CanvasRenderingContext2D, kit: Kit, sx: number, sy: number): void {
  g.fillStyle = kit.shirt;
  g.fillRect(sx - 2, sy, 5, 4);
  g.fillStyle = kit.shirt2;
  switch (kit.pattern) {
    case 'stripes':
      g.fillRect(sx - 1, sy, 1, 4);
      g.fillRect(sx + 1, sy, 1, 4);
      break;
    case 'hoops':
      g.fillRect(sx - 2, sy + 1, 5, 1);
      g.fillRect(sx - 2, sy + 3, 5, 1);
      break;
    case 'halves':
      g.fillRect(sx + 1, sy, 2, 4);
      break;
    case 'sash':
      for (let i = 0; i < 4; i++) g.fillRect(sx - 2 + i, sy + i, 2, 1);
      break;
    default:
      break;
  }
}

/** Draws a ~7x13 pixel player standing with feet at (sx, sy). */
export function drawPlayerSprite(
  g: CanvasRenderingContext2D, kit: Kit, skin: string, hair: string,
  sx: number, sy: number, fy: number, frame: number, keeper = false,
): void {
  const k: Kit = keeper ? { ...kit, shirt: kit.gk, shirt2: kit.gk, pattern: 'plain', shorts: '#202020', socks: kit.gk } : kit;
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.fillRect(sx - 3, sy - 1, 7, 2);
  // Legs (skin above socks), animated when running.
  const lUp = frame === 1 ? 1 : 0;
  const rUp = frame === 3 ? 1 : 0;
  g.fillStyle = skin;
  g.fillRect(sx - 2, sy - 4 - lUp, 2, 1);
  g.fillRect(sx + 1, sy - 4 - rUp, 2, 1);
  g.fillStyle = k.socks;
  g.fillRect(sx - 2, sy - 3 - lUp, 2, 3);
  g.fillRect(sx + 1, sy - 3 - rUp, 2, 3);
  g.fillStyle = k.shorts;
  g.fillRect(sx - 2, sy - 6, 5, 2);
  drawShirt(g, k, sx, sy - 10);
  // Arms swing opposite to legs.
  const aSwing = frame === 1 ? -1 : frame === 3 ? 1 : 0;
  g.fillStyle = k.shirt;
  g.fillRect(sx - 3, sy - 10 + aSwing, 1, 2);
  g.fillRect(sx + 3, sy - 10 - aSwing, 1, 2);
  g.fillStyle = skin;
  g.fillRect(sx - 3, sy - 8 + aSwing, 1, 1);
  g.fillRect(sx + 3, sy - 8 - aSwing, 1, 1);
  // Head: facing away from the camera shows only hair.
  g.fillStyle = fy < -0.3 ? hair : skin;
  g.fillRect(sx - 1, sy - 13, 3, 3);
  g.fillStyle = hair;
  g.fillRect(sx - 1, sy - 13, 3, 1);
}

/** Sliding, diving or lying player. Drawn along the direction of travel. */
function drawLying(g: CanvasRenderingContext2D, kit: Kit, p: Player, sx: number, sy: number, keeper: boolean, lift: number): void {
  const shirt = keeper ? kit.gk : kit.shirt;
  const shorts = keeper ? '#202020' : kit.shorts;
  const socks = keeper ? kit.gk : kit.socks;
  g.fillStyle = 'rgba(0,0,0,0.3)';
  const horizontal = Math.abs(p.fx) >= Math.abs(p.fy);
  const y = sy - lift;
  if (horizontal) {
    const s = p.fx >= 0 ? 1 : -1;
    const r = (dx: number, dy: number, w: number, h: number) => g.fillRect(s > 0 ? sx + dx : sx - dx - w + 1, y + dy, w, h);
    g.fillRect(sx - 6, sy - 1, 13, 2);
    g.fillStyle = p.hair; r(-7, -4, 2, 3);
    g.fillStyle = p.skin; r(-5, -4, 1, 3);
    g.fillStyle = shirt; r(-4, -5, 4, 4);
    g.fillStyle = shorts; r(0, -4, 2, 3);
    g.fillStyle = socks; r(2, -3, 4, 1); r(2, -1, 3, 1);
    g.fillStyle = p.skin; r(keeper ? -8 : 6, -3, 1, 1);
  } else {
    const s = p.fy >= 0 ? 1 : -1;
    const r = (dx: number, dy: number, w: number, h: number) => g.fillRect(sx + dx, s > 0 ? y + dy : y - dy - h + 1, w, h);
    g.fillRect(sx - 3, sy - 1, 7, 2);
    g.fillStyle = p.hair; r(-1, -9, 3, 2);
    g.fillStyle = shirt; r(-2, -7, 5, 4);
    g.fillStyle = shorts; r(-2, -3, 5, 2);
    g.fillStyle = socks; r(-2, -1, 2, 4); r(1, -1, 2, 3);
  }
}

function drawBall(g: CanvasRenderingContext2D, b: Ball, sx: number, sy: number): void {
  const z = Math.round(b.z);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(sx - 1, sy, 3 + (z > 6 ? 1 : 0), 1);
  const y = sy - 2 - z;
  g.fillStyle = '#ffffff';
  g.fillRect(sx - 1, y, 3, 3);
  g.fillStyle = '#9a9a9a';
  const f = Math.floor(b.spin / 6) % 4;
  g.fillRect(sx - 1 + (f === 1 || f === 2 ? 2 : 0), y + (f >= 2 ? 2 : 0), 1, 1);
}

export class MatchRenderer {
  readonly pitch: HTMLCanvasElement;
  private goalTop: HTMLCanvasElement;
  private goalBottom: HTMLCanvasElement;
  private t = 0;

  constructor() {
    this.pitch = buildPitch();
    this.goalTop = buildGoal(true);
    this.goalBottom = buildGoal(false);
  }

  /** Draw the pitch with the camera centred on (cx, cy). Returns the top-left world offset. */
  drawPitch(g: CanvasRenderingContext2D, cx: number, cy: number): [number, number] {
    const ox = Math.round(cx - VIEW_W / 2);
    const oy = Math.round(cy - VIEW_H / 2);
    g.drawImage(this.pitch, ox + MARGIN, oy + MARGIN, VIEW_W, VIEW_H, 0, 0, VIEW_W, VIEW_H);
    return [ox, oy];
  }

  draw(g: CanvasRenderingContext2D, m: Match, dt: number): void {
    this.t += dt;
    const [ox, oy] = this.drawPitch(g, m.camX, m.camY);

    // Painter's algorithm: sort everything by ground y.
    type Item = { y: number; draw: () => void };
    const items: Item[] = [];
    const onScreen = (x: number, y: number) => x - ox > -20 && x - ox < VIEW_W + 20 && y - oy > -30 && y - oy < VIEW_H + 30;
    for (const p of m.players) {
      if (onScreen(p.x, p.y)) items.push({ y: p.y, draw: () => this.drawPlayer(g, m, p, Math.round(p.x - ox), Math.round(p.y - oy)) });
    }
    const b = m.ball;
    items.push({ y: b.y, draw: () => drawBall(g, b, Math.round(b.x - ox), Math.round(b.y - oy)) });
    items.push({ y: -0.5, draw: () => g.drawImage(this.goalTop, CX - GOAL_HALF - 2 - ox, -GOAL_DEPTH - CROSSBAR - 1 - oy) });
    items.push({ y: PITCH_H + GOAL_DEPTH + 1, draw: () => g.drawImage(this.goalBottom, CX - GOAL_HALF - 2 - ox, PITCH_H - CROSSBAR - oy) });
    items.sort((a, c) => a.y - c.y);
    for (const it of items) it.draw();

    // Human markers on top of everything.
    for (const h of m.humans) {
      const p = h.player;
      if (!p) continue;
      const sx = Math.round(p.x - ox);
      const sy = Math.round(p.y - oy);
      g.fillStyle = '#000000';
      g.fillRect(sx - 3, sy - 21, 7, 1);
      g.fillStyle = h.color;
      g.fillRect(sx - 2, sy - 20, 5, 1);
      g.fillRect(sx - 1, sy - 19, 3, 1);
      g.fillRect(sx, sy - 18, 1, 1);
      if (m.humans.length > 1) drawText(g, String(h.num), sx + 4, sy - 23, h.color, 1, 'left');
      const r = m.restart;
      if (m.phase === 'restart' && r?.ready && r.taker === p && Math.floor(this.t * 3) % 2 === 0) {
        drawText(g, 'KICK!', sx, sy - 30, '#ffffff', 1, 'center');
      }
      if (h.charging) {
        const w = Math.round(Math.min(1, h.charge / 0.55) * 9);
        g.fillStyle = '#000000';
        g.fillRect(sx - 5, sy - 16, 11, 3);
        g.fillStyle = w > 6 ? '#ff4040' : w > 3 ? '#ffb020' : '#ffff40';
        g.fillRect(sx - 4, sy - 15, w, 1);
      }
    }
    this.drawHud(g, m);
  }

  private drawPlayer(g: CanvasRenderingContext2D, m: Match, p: Player, sx: number, sy: number): void {
    const kit = p.team.kit;
    if (p.state === 'slide' || p.state === 'down' || p.state === 'dive') {
      drawLying(g, kit, p, sx, sy, p.isGK, p.state === 'dive' ? 4 : 0);
      return;
    }
    const moving = Math.hypot(p.vx, p.vy) > 10;
    const frame = moving ? Math.floor(p.anim * 2) % 4 : 0;
    drawPlayerSprite(g, kit, p.skin, p.hair, sx, sy, p.fy, frame, p.isGK);
    if (p.holding && m.ball.owner === p) {
      // Ball in the keeper's hands is drawn by drawBall; arms up for flair.
      g.fillStyle = p.skin;
      g.fillRect(sx - 3, sy - 11, 1, 1);
      g.fillRect(sx + 3, sy - 11, 1, 1);
    }
  }

  private drawHud(g: CanvasRenderingContext2D, m: Match): void {
    const [home, away] = m.teams;
    // Scoreboard
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(3, 3, 79, 11);
    g.fillStyle = home.kit.shirt;
    g.fillRect(5, 5, 3, 7);
    g.fillStyle = away.kit.shirt;
    g.fillRect(77, 5, 3, 7);
    drawText(g, `${home.data.short} ${home.score}-${away.score} ${away.data.short}`, 43, 6, '#ffffff', 1, 'center');
    // Clock
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(VIEW_W - 26, 3, 23, 11);
    drawText(g, `${m.minute()}'`, VIEW_W - 6, 6, '#ffffff', 1, 'right');

    this.drawRadar(g, m);

    if (m.bannerT > 0 && m.banner) {
      if (m.bannerBig) {
        const flash = Math.floor(this.t * 8) % 2 ? '#ffe45a' : '#ffffff';
        drawText(g, m.banner, VIEW_W / 2, 70, flash, 5, 'center');
      } else {
        g.fillStyle = 'rgba(0,0,0,0.55)';
        g.fillRect(VIEW_W / 2 - 60, 24, 120, 16);
        drawText(g, m.banner, VIEW_W / 2, 29, '#ffffff', 1, 'center');
      }
    }
  }

  private drawRadar(g: CanvasRenderingContext2D, m: Match): void {
    const w = 36;
    const h = 56;
    const x0 = VIEW_W - w - 4;
    const y0 = VIEW_H - h - 4;
    const sx = w / PITCH_W;
    const sy = h / PITCH_H;
    g.fillStyle = 'rgba(0,40,0,0.55)';
    g.fillRect(x0, y0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(x0, y0 + h / 2, w, 1);
    g.fillRect(x0 + w / 2 - 3, y0, 7, 1);
    g.fillRect(x0 + w / 2 - 3, y0 + h - 1, 7, 1);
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
