import {
  BASE_SPEED, BOX_DEPTH, BOX_HALF, CROSSBAR, CX, CY, GOAL_DEPTH, GOAL_HALF,
  GRAVITY, AIR_K, ROLL_K, HUMAN_COLORS, MARGIN, PITCH_H, PITCH_W, SIX_DEPTH, SIX_HALF, VIEW_H, VIEW_W,
} from '../core/constants';
import { sound } from '../core/audio';
import type { Device } from '../core/input';
import { clamp, dist, norm, pick, rand, sign } from '../core/math';
import { awayKit, homeKit, type TeamData } from '../data/teams';
import { aiControl, aiRestartKick } from './ai';
import { Ball, Human, Player, Team, type Role, type Tuning } from './entities';

export type Phase = 'restart' | 'play' | 'goal' | 'interval' | 'over';
export type RestartType = 'kickoff' | 'throwin' | 'corner' | 'goalkick';

export interface Restart {
  type: RestartType;
  team: Team;
  x: number;
  y: number;
  /** Direction the taker faces (into the pitch). */
  fx: number;
  fy: number;
  taker: Player;
  ready: boolean;
  t: number;
  readyT: number;
  aiDelay: number;
}

export interface HumanSetup {
  device: Device;
  side: 0 | 1;
}

export interface MatchConfig {
  home: TeamData;
  away: TeamData;
  halfSeconds: number;
  level: number;
  humans: HumanSetup[];
}

/** Things that happened this step, for visual effects to react to. */
export interface MatchEvent {
  type: 'kick' | 'tackle' | 'post' | 'goal' | 'save' | 'bounce';
  x: number;
  y: number;
  power: number;
}

export interface PassOptions {
  dirX?: number;
  dirY?: number;
  cone?: number;
  minDist?: number;
  maxDist: number;
  /** Bonus per pixel the target is further up the pitch. */
  forward: number;
}

export const LEVELS: readonly Tuning[] = [
  { name: 'EASY', speed: 0.86, shotError: 0.6, steal: 0.12, slideRate: 0.3, keeper: 0.7, reaction: 1.6, passiness: 0.2 },
  { name: 'NORMAL', speed: 0.94, shotError: 0.35, steal: 0.2, slideRate: 0.8, keeper: 0.82, reaction: 1.0, passiness: 0.3 },
  { name: 'HARD', speed: 1.0, shotError: 0.18, steal: 0.28, slideRate: 1.3, keeper: 0.9, reaction: 0.7, passiness: 0.35 },
];

/** 4-4-2. x: lateral (0 = left as seen by the team), n: depth from own goal. */
const FORMATION: ReadonlyArray<{ role: Role; x: number; n: number }> = [
  { role: 'GK', x: 0.5, n: 0.02 },
  { role: 'DEF', x: 0.14, n: 0.18 }, { role: 'DEF', x: 0.38, n: 0.15 }, { role: 'DEF', x: 0.62, n: 0.15 }, { role: 'DEF', x: 0.86, n: 0.18 },
  { role: 'MID', x: 0.14, n: 0.4 }, { role: 'MID', x: 0.38, n: 0.35 }, { role: 'MID', x: 0.62, n: 0.35 }, { role: 'MID', x: 0.86, n: 0.4 },
  { role: 'FWD', x: 0.4, n: 0.58 }, { role: 'FWD', x: 0.6, n: 0.58 },
];
const KICKOFF_N: Record<Role, number> = { GK: 0.02, DEF: 0.16, MID: 0.32, FWD: 0.44 };

const SKINS = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];
const HAIRS = ['#2b1d0e', '#4a2f17', '#d9b55a', '#151515', '#8a3b12'];

const TAP_TIME = 0.15; // shorter press = pass, longer = shot
const MAX_CHARGE = 0.55;
const AFTERTOUCH = 0.5;

export class Match {
  readonly teams: [Team, Team];
  readonly ball = new Ball();
  readonly humans: Human[] = [];
  readonly players: Player[] = [];
  phase: Phase = 'restart';
  restart: Restart | null = null;
  half = 1;
  clock = 0;
  phaseT = 0;
  banner = '';
  bannerT = 0;
  bannerBig = false;
  camX = CX;
  camY = CY;
  /** The team that scored most recently (for the banner and celebrations). */
  scorer: Team | null = null;
  /** Drained by the renderer each frame; capped so headless runs don't grow it forever. */
  readonly events: MatchEvent[] = [];
  private kickoffFirst: Team;
  private nextKickoff: Team;
  private chasers = new Map<Team, Player | null>();

  constructor(readonly cfg: MatchConfig) {
    const hk = homeKit(cfg.home);
    const ak = awayKit(cfg.away, hk);
    const hasHumans = (s: number) => cfg.humans.some((h) => h.side === s);
    // Teams with people on them get "normal" AI teammates; CPU teams use the chosen level.
    const tuning = (s: number) => (hasHumans(s) ? LEVELS[1] : (LEVELS[cfg.level] ?? LEVELS[1]));
    this.teams = [new Team(0, cfg.home, hk, 1, tuning(0)), new Team(1, cfg.away, ak, -1, tuning(1))];
    for (const t of this.teams) {
      FORMATION.forEach((f, i) => {
        const p = new Player(t, i, f.role, f.x, f.n, pick(SKINS), pick(HAIRS));
        t.players.push(p);
        this.players.push(p);
      });
    }
    cfg.humans.forEach((hs, i) => {
      const t = this.teams[hs.side];
      const h = new Human(hs.device, i + 1, HUMAN_COLORS[i % HUMAN_COLORS.length], t);
      t.humans.push(h);
      this.humans.push(h);
    });
    this.kickoffFirst = this.teams[Math.random() < 0.5 ? 0 : 1];
    this.nextKickoff = this.kickoffFirst;
    this.setupKickoff(this.kickoffFirst);
    this.showBanner(`${cfg.home.name} V ${cfg.away.name}`, 2.5);
  }

  private emit(type: MatchEvent['type'], x: number, y: number, power = 0): void {
    if (this.events.length < 64) this.events.push({ type, x, y, power });
  }

  other(t: Team): Team {
    return t === this.teams[0] ? this.teams[1] : this.teams[0];
  }

  /** Match minute for the clock display (0-90). */
  minute(): number {
    const m = Math.floor((this.clock / this.cfg.halfSeconds) * 45);
    return Math.min(45, m) + (this.half - 1) * 45;
  }

  // ---------------------------------------------------------------- main loop

  step(dt: number): void {
    if (this.phase === 'over') return;
    const b = this.ball;
    b.px = b.x;
    b.py = b.y;
    this.bannerT -= dt;
    for (const h of this.humans) {
      h.switchLock -= dt;
      h.aBuffer = h.device.aPressed ? 0.25 : h.aBuffer - dt;
    }
    const running = this.phase === 'play' || (this.phase === 'restart' && this.restart?.type !== 'kickoff');
    if (running) this.clock += dt;

    this.computeChasers();
    if (this.phase === 'restart') this.updateRestart(dt);
    this.updatePlayers(dt);
    this.updateBall(dt);
    if (this.phase === 'play') {
      this.checkPossession();
      this.checkSteals();
      this.checkBallOut();
    }
    this.autoSwitch();

    if (this.phase === 'goal' || this.phase === 'interval') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) this.advancePhase();
    } else if ((this.phase === 'play' || this.phase === 'restart') && this.clock >= this.cfg.halfSeconds) {
      this.endHalf();
    }
    this.updateCamera(dt);
  }

  private advancePhase(): void {
    if (this.phase === 'goal') {
      this.setupKickoff(this.nextKickoff);
    } else if (this.phase === 'interval') {
      if (this.half === 1) {
        this.half = 2;
        this.clock = 0;
        for (const t of this.teams) t.dir = t.dir > 0 ? -1 : 1;
        this.setupKickoff(this.other(this.kickoffFirst));
        this.showBanner('SECOND HALF', 1.5);
      } else {
        this.phase = 'over';
      }
    }
  }

  private endHalf(): void {
    sound.whistle(this.half === 1 ? 2 : 3, true);
    this.showBanner(this.half === 1 ? 'HALF TIME' : 'FULL TIME', 3.5);
    this.phase = 'interval';
    this.phaseT = 3.5;
    this.restart = null;
    this.ball.owner = null;
    for (const p of this.players) {
      p.locked = false;
      p.holding = false;
    }
  }

  private showBanner(text: string, t: number, big = false): void {
    this.banner = text;
    this.bannerT = t;
    this.bannerBig = big;
  }

  // ---------------------------------------------------------------- restarts

  setupKickoff(team: Team): void {
    for (const t of this.teams) {
      for (const p of t.players) {
        let n = KICKOFF_N[p.role];
        if (t !== team && p.role === 'FWD') n = 0.41;
        p.x = t.wx(p.homeX);
        p.y = t.wy(n);
        p.vx = p.vy = p.dvx = p.dvy = 0;
        p.fx = 0;
        p.fy = t.dir;
        p.state = 'run';
        p.locked = false;
        p.holding = false;
        p.kickCooldown = 0;
      }
    }
    // The taker stands at the centre spot, facing his strike partner for an easy first pass.
    const taker = team.players[9];
    const partner = team.players[10];
    partner.y = team.wy(0.47);
    const [fx, fy] = norm(partner.x - CX, partner.y - CY);
    taker.x = CX - fx * 5;
    taker.y = CY - fy * 4;
    taker.fx = fx;
    taker.fy = fy;
    this.ball.place(CX, CY);
    for (const t of this.teams) this.assignHumansForKickoff(t, t === team ? taker : null);
    taker.locked = true;
    this.ball.owner = taker;
    this.restart = { type: 'kickoff', team, x: CX, y: CY, fx, fy, taker, ready: true, t: 0, readyT: 0, aiDelay: 1.2 };
    this.phase = 'restart';
    this.nextKickoff = this.other(team);
    sound.whistle();
  }

  private assignHumansForKickoff(t: Team, first: Player | null): void {
    for (const p of t.players) p.human = null;
    const avail = t.players
      .filter((p) => !p.isGK && p !== first)
      .sort((a, b) => dist(a.x, a.y, CX, CY) - dist(b.x, b.y, CX, CY));
    if (first) avail.unshift(first);
    t.humans.forEach((h, i) => {
      const q = avail[i] ?? null;
      h.player = q;
      h.charging = false;
      if (q) q.human = h;
    });
  }

  private startRestart(type: RestartType, team: Team, x: number, y: number): void {
    const b = this.ball;
    b.place(x, y);
    for (const p of this.players) {
      p.locked = false;
      p.holding = false;
    }
    let fx = 0;
    let fy = 0;
    if (type === 'throwin') {
      fx = x <= 0 ? 1 : -1;
    } else if (type === 'corner') {
      [fx, fy] = norm(CX - x, team.attackGoalY - team.dir * 70 - y);
    } else {
      fy = team.dir;
    }
    let taker: Player;
    if (type === 'goalkick') {
      taker = team.players[0];
    } else {
      taker = this.nearest(team.players.filter((p) => !p.isGK), x, y)!;
      if (team.humans.length) {
        const h = this.nearestHuman(team, x, y) ?? team.humans[0];
        this.assignHuman(h, taker);
      }
    }
    this.restart = { type, team, x, y, fx, fy, taker, ready: false, t: 0, readyT: 0, aiDelay: rand(0.6, 1.2) * team.tuning.reaction };
    this.phase = 'restart';
    const label = { throwin: 'THROW-IN', corner: 'CORNER', goalkick: 'GOAL KICK', kickoff: 'KICK OFF' }[type];
    this.showBanner(label, 1.4);
    sound.whistle();
  }

  private updateRestart(dt: number): void {
    const r = this.restart;
    if (!r) return;
    r.t += dt;
    if (r.ready) {
      r.readyT += dt;
      if (!r.taker.human && r.readyT > r.aiDelay) aiRestartKick(this, r);
    }
  }

  private moveTakerToSpot(p: Player, r: Restart): void {
    const tx = r.x - r.fx * 5;
    const ty = r.y - r.fy * 4;
    const d = dist(p.x, p.y, tx, ty);
    if (d < 2 || r.t > 3) {
      p.x = tx;
      p.y = ty;
      p.vx = p.vy = 0;
      p.fx = r.fx;
      p.fy = r.fy;
      p.locked = true;
      p.state = 'run';
      r.ready = true;
      this.ball.owner = p;
    } else {
      const s = this.speedOf(p);
      p.dvx = ((tx - p.x) / d) * s;
      p.dvy = ((ty - p.y) / d) * s;
    }
  }

  // ---------------------------------------------------------------- players

  speedOf(p: Player): number {
    let s = BASE_SPEED * p.team.speedMul * (p.human ? 1 : p.team.tuning.speed);
    if (this.ball.owner === p) s *= 0.9;
    if (p.isGK) s *= 0.95;
    return s;
  }

  private updatePlayers(dt: number): void {
    const r = this.restart;
    const k = Math.min(1, 10 * dt);
    for (const p of this.players) {
      p.kickCooldown -= dt;
      p.stealCooldown -= dt;
      if (p.state === 'slide') {
        this.updateSlide(p, dt);
      } else if (p.state === 'dive' || p.state === 'down') {
        p.stateT -= dt;
        const f = Math.exp(-4 * dt);
        p.vx *= f;
        p.vy *= f;
        if (p.stateT <= 0) {
          if (p.state === 'dive') {
            p.state = 'down';
            p.stateT = 0.35;
          } else {
            p.state = 'run';
          }
        }
      } else {
        p.dvx = 0;
        p.dvy = 0;
        if (r && r.taker === p && !r.ready) this.moveTakerToSpot(p, r);
        else if (this.phase === 'restart' && r?.type === 'kickoff' && p !== r.taker) {
          // everyone waits for the kick-off
        } else if (p.human && !p.isGK) this.controlHuman(p.human, dt);
        else if (!p.locked) aiControl(this, p, dt);
        p.vx += (p.dvx - p.vx) * k;
        p.vy += (p.dvy - p.vy) * k;
        if (p.locked) p.vx = p.vy = 0;
      }
      p.x = clamp(p.x + p.vx * dt, -MARGIN + 8, PITCH_W + MARGIN - 8);
      p.y = clamp(p.y + p.vy * dt, -MARGIN + 16, PITCH_H + MARGIN - 8);
      if (p.isGK) p.y = clamp(p.y, 2, PITCH_H - 2);
      const sp = Math.hypot(p.vx, p.vy);
      if (!p.human && p.state === 'run' && !p.locked && sp > 15) {
        p.fx = p.vx / sp;
        p.fy = p.vy / sp;
      }
      p.anim += dt * (sp / 55);
    }
    this.separate();
    if (r && this.phase === 'restart' && r.type !== 'kickoff') this.keepOpponentsBack(r);
    this.attachBall();
  }

  private separate(): void {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i];
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 36 || d2 < 0.0001) continue;
        const d = Math.sqrt(d2);
        const push = (6 - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        if (!a.locked) {
          a.x -= nx * push;
          a.y -= ny * push;
        }
        if (!b.locked) {
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }

  private keepOpponentsBack(r: Restart): void {
    const R = 40;
    for (const p of this.other(r.team).players) {
      const dx = p.x - r.x;
      const dy = p.y - r.y;
      const d = Math.hypot(dx, dy);
      if (d < R && d > 0.01) {
        p.x = r.x + (dx / d) * R;
        p.y = r.y + (dy / d) * R;
      }
    }
  }

  private attachBall(): void {
    const b = this.ball;
    const o = b.owner;
    if (!o) return;
    if (o.holding) {
      b.x = o.x + o.fx * 2;
      b.y = o.y + 1;
      b.z = 7;
    } else {
      b.x = o.x + o.fx * 5;
      b.y = o.y + o.fy * 4;
      b.z = 0;
    }
    b.vx = o.vx;
    b.vy = o.vy;
    b.vz = 0;
  }

  // ---------------------------------------------------------------- human control

  private controlHuman(h: Human, dt: number): void {
    const p = h.player;
    if (!p) return;
    const d = h.device;
    const b = this.ball;
    let ix = d.x;
    let iy = d.y;
    let mag = Math.hypot(ix, iy);
    if (mag > 1) {
      ix /= mag;
      iy /= mag;
      mag = 1;
    }
    if (mag > 0.25) {
      const fx = ix / mag;
      const fy = iy / mag;
      const r = this.restart;
      const mustFaceIn = p.locked && r && r.type !== 'kickoff';
      if (!mustFaceIn || fx * r.fx + fy * r.fy > 0.15) {
        p.fx = fx;
        p.fy = fy;
      }
    }

    if (!p.locked) {
      const receiving = b.receiver === p && !b.owner;
      if (receiving && (mag < 0.25 || h.switchLock > 0)) {
        // Help the receiver meet the pass when the player isn't steering.
        const t = Math.min(dist(p.x, p.y, b.x, b.y) / 200, 0.8);
        this.runTo(p, b.x + b.vx * t, b.y + b.vy * t, 1);
      } else {
        const s = this.speedOf(p);
        p.dvx = ix * s;
        p.dvy = iy * s;
      }
    }

    if (b.owner === p) {
      if (p.locked && this.restart?.type === 'throwin') {
        if (d.aPressed) this.throwIn(p, false, h);
        else if (d.bPressed) this.throwIn(p, true, h);
        return;
      }
      if (d.aPressed) {
        h.charging = true;
        h.charge = 0;
      }
      if (h.charging) {
        if (d.a) {
          h.charge += dt;
          if (h.charge >= MAX_CHARGE) this.humanRelease(h);
        } else {
          this.humanRelease(h);
        }
      }
      if (b.owner === p && d.bPressed) {
        h.charging = false;
        this.humanLob(p, h);
      }
    } else {
      h.charging = false;
      if (p.locked || p.state !== 'run') return;
      if (d.aPressed && this.canSlide(p)) this.startSlide(p);
      if (d.bPressed) this.switchPlayer(h);
    }
  }

  private canSlide(p: Player): boolean {
    const b = this.ball;
    if (this.phase !== 'play') return false;
    if (b.owner) return b.owner.team !== p.team && !b.owner.holding;
    // A loose ball right next to us: the press is a first-time kick, not a slide.
    if (dist(p.x, p.y, b.x, b.y) < 24 && b.z < 18) return false;
    if (b.receiver && b.receiver.team === p.team) return false;
    return true;
  }

  private humanRelease(h: Human): void {
    const p = h.player;
    h.charging = false;
    if (!p || this.ball.owner !== p) return;
    if (h.charge < TAP_TIME) {
      this.passDirection(p, p.fx, p.fy, h);
    } else {
      const power = clamp((h.charge - TAP_TIME) / (MAX_CHARGE - TAP_TIME), 0, 1);
      const [ax, ay] = this.aimAssist(p, p.fx, p.fy);
      this.shoot(p, ax, ay, power, h);
    }
  }

  private humanLob(p: Player, h: Human): void {
    const t = p.team;
    const inFinalThird = t.ny(p.y) > 0.7;
    const wide = Math.abs(p.x - CX) > BOX_HALF * 0.5;
    const boxX = CX + rand(-30, 30);
    const boxY = t.attackGoalY - t.dir * rand(35, 70);
    const [bx, by] = norm(boxX - p.x, boxY - p.y);
    if (inFinalThird && wide && p.fx * bx + p.fy * by > 0.2) {
      this.lobTo(p, boxX, boxY, h);
      return;
    }
    const q = this.findPassTarget(p, { dirX: p.fx, dirY: p.fy, cone: 0.7, minDist: 70, maxDist: 340, forward: 0 });
    if (q) this.lobTo(p, q.x + q.vx * 0.6, q.y + q.vy * 0.6, h, q);
    else this.lobTo(p, p.x + p.fx * 170, p.y + p.fy * 170, h);
  }

  /** Nudges a shot that is just off target into the goal mouth. */
  aimAssist(p: Player, fx: number, fy: number): [number, number] {
    const gy = p.team.attackGoalY;
    const dy = gy - p.y;
    if (Math.abs(dy) > 300 || fy * dy <= 0) return [fx, fy];
    const xHit = p.x + (fx / fy) * dy;
    if (Math.abs(xHit - CX) > GOAL_HALF + 24) return [fx, fy];
    const x = clamp(xHit, CX - GOAL_HALF + 5, CX + GOAL_HALF - 5);
    return norm(x - p.x, dy);
  }

  switchPlayer(h: Human): void {
    const b = this.ball;
    const px = b.x + b.vx * 0.25;
    const py = b.y + b.vy * 0.25;
    const q = this.nearest(h.team.players.filter((p) => !p.isGK && !p.human && p.state === 'run'), px, py);
    if (q) this.assignHuman(h, q);
  }

  assignHuman(h: Human, q: Player): void {
    if (h.player === q) return;
    const other = q.human;
    const old = h.player;
    if (old) old.human = null;
    if (other && other !== h) {
      other.player = old;
      if (old) old.human = other;
    }
    h.player = q;
    q.human = h;
    h.switchLock = 0.35;
    h.charging = false;
  }

  /** Keeps each human on the most useful player, the way arcade football games do. */
  private autoSwitch(): void {
    if (this.phase === 'goal' || this.phase === 'interval') return;
    const b = this.ball;
    for (const t of this.teams) {
      if (!t.humans.length) continue;
      const o = b.owner;
      if (o && o.team === t) {
        if (!o.human && !o.isGK) {
          const h = b.passHuman && b.passHuman.team === t ? b.passHuman : this.nearestHuman(t, o.x, o.y);
          if (h) this.assignHuman(h, o);
        }
        continue;
      }
      if (this.phase !== 'play') continue;
      if (!o && b.receiver && b.receiver.team === t) continue;
      const px = b.x + b.vx * 0.2;
      const py = b.y + b.vy * 0.2;
      const best = this.nearest(t.players.filter((p) => !p.isGK), px, py);
      if (!best || best.human) continue;
      const h = this.nearestHuman(t, px, py);
      if (!h || h.switchLock > 0 || h.charging) continue;
      const hp = h.player;
      if (hp && hp.state !== 'run') continue;
      const hd = hp ? dist(hp.x, hp.y, px, py) : Infinity;
      if (dist(best.x, best.y, px, py) < hd - 25) this.assignHuman(h, best);
    }
  }

  private nearestHuman(t: Team, x: number, y: number): Human | null {
    let best: Human | null = null;
    let bd = Infinity;
    for (const h of t.humans) {
      if (!h.player) return h;
      const d = dist(h.player.x, h.player.y, x, y);
      if (d < bd) {
        bd = d;
        best = h;
      }
    }
    return best;
  }

  nearest(list: Player[], x: number, y: number): Player | null {
    let best: Player | null = null;
    let bd = Infinity;
    for (const p of list) {
      const d = dist(p.x, p.y, x, y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  runTo(p: Player, tx: number, ty: number, frac: number): void {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 2.5) {
      p.dvx = p.dvy = 0;
      return;
    }
    const s = Math.min(this.speedOf(p) * frac, d * 5);
    p.dvx = (dx / d) * s;
    p.dvy = (dy / d) * s;
  }

  // ---------------------------------------------------------------- kicking

  kick(p: Player, vx: number, vy: number, vz: number, h: Human | null = null, receiver: Player | null = null): void {
    const b = this.ball;
    b.owner = null;
    p.holding = false;
    p.locked = false;
    b.vx = vx;
    b.vy = vy;
    b.vz = vz;
    if (vz > 0) b.z = Math.max(b.z, 1);
    b.lastTouch = p;
    b.receiver = receiver;
    b.passHuman = h;
    b.atHuman = h;
    b.atT = h ? AFTERTOUCH : 0;
    p.kickCooldown = 0.3;
    sound.kick(Math.hypot(vx, vy));
    this.emit('kick', b.x, b.y, Math.hypot(vx, vy));
    if (this.phase === 'restart') {
      this.phase = 'play';
      this.restart = null;
    }
    // Pass-and-follow: control jumps to the player receiving the pass.
    if (h && receiver && !receiver.isGK && receiver.team === h.team && !receiver.human) this.assignHuman(h, receiver);
  }

  passTo(p: Player, q: Player, h: Human | null = null): void {
    const d0 = dist(p.x, p.y, q.x, q.y);
    const lead = (d0 / 260) * 0.7;
    const tx = q.x + q.vx * lead;
    const ty = q.y + q.vy * lead;
    const d = dist(p.x, p.y, tx, ty);
    if (d > 250) {
      this.lobTo(p, tx, ty, h, q);
      return;
    }
    const v = clamp(ROLL_K * d + 75, 150, 430);
    const [nx, ny] = norm(tx - p.x, ty - p.y);
    this.kick(p, nx * v, ny * v, 0, h, q);
  }

  passDirection(p: Player, fx: number, fy: number, h: Human | null = null): void {
    const q = this.findPassTarget(p, { dirX: fx, dirY: fy, cone: 0.6, maxDist: 330, forward: 0 });
    if (q) this.passTo(p, q, h);
    else this.kick(p, fx * 270, fy * 270, 0, h);
  }

  shoot(p: Player, fx: number, fy: number, power: number, h: Human | null = null): void {
    const v = 300 + 200 * power;
    const vz = 20 + 100 * power + rand(0, 15);
    this.kick(p, fx * v, fy * v, vz, h);
  }

  lobTo(p: Player, tx: number, ty: number, h: Human | null = null, q: Player | null = null): void {
    const d = Math.max(20, dist(p.x, p.y, tx, ty));
    const vz = clamp(100 + d * 0.4, 140, 270);
    const T = (2 * vz) / GRAVITY;
    const v = ((d * AIR_K) / (1 - Math.exp(-AIR_K * T))) * 0.9;
    const [nx, ny] = norm(tx - p.x, ty - p.y);
    this.kick(p, nx * v, ny * v, vz, h, q);
  }

  throwIn(p: Player, long: boolean, h: Human | null = null): void {
    this.ball.z = 8;
    if (long) {
      this.lobTo(p, p.x + p.fx * 140, p.y + p.fy * 140, h);
      return;
    }
    const q = this.findPassTarget(p, { dirX: p.fx, dirY: p.fy, cone: 0.4, maxDist: 180, forward: 0 });
    if (q) {
      const d = dist(p.x, p.y, q.x, q.y);
      const v = clamp(ROLL_K * d + 60, 120, 300);
      const [nx, ny] = norm(q.x - p.x, q.y - p.y);
      this.kick(p, nx * v, ny * v, 50, h, q);
    } else {
      this.kick(p, p.fx * 200, p.fy * 200, 50, h);
    }
  }

  startSlide(p: Player): void {
    p.state = 'slide';
    p.stateT = 0.45;
    p.vx = p.fx * 200;
    p.vy = p.fy * 200;
    sound.tackle();
  }

  private updateSlide(p: Player, dt: number): void {
    p.stateT -= dt;
    const f = Math.exp(-2.2 * dt);
    p.vx *= f;
    p.vy *= f;
    const b = this.ball;
    if (p.kickCooldown <= 0 && b.z < 6 && dist(p.x + p.fx * 4, p.y + p.fy * 4, b.x, b.y) < 9) {
      const o = b.owner;
      if (!o || (o.team !== p.team && !o.holding)) {
        if (o) {
          o.state = 'down';
          o.stateT = 0.5;
          if (o.human) o.human.charging = false;
        }
        const sp = Math.hypot(p.vx, p.vy);
        b.owner = null;
        b.vx = p.fx * (150 + sp * 0.6) + rand(-40, 40);
        b.vy = p.fy * (150 + sp * 0.6) + rand(-40, 40);
        b.vz = 40;
        b.lastTouch = p;
        b.receiver = null;
        b.atHuman = null;
        p.kickCooldown = 0.25;
        sound.tackle();
        this.emit('tackle', b.x, b.y);
      }
    }
    if (p.stateT <= 0) {
      p.state = 'down';
      p.stateT = 0.3;
    }
  }

  /** Best teammate to pass to, optionally only within a cone around (dirX, dirY). */
  findPassTarget(p: Player, o: PassOptions): Player | null {
    let best: Player | null = null;
    let bestS = -Infinity;
    const opps = this.other(p.team).players;
    for (const q of p.team.players) {
      if (q === p || q.isGK || q.state !== 'run') continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < (o.minDist ?? 30) || d > o.maxDist) continue;
      let s = 0;
      if (o.dirX !== undefined && o.dirY !== undefined) {
        const c = (dx * o.dirX + dy * o.dirY) / d;
        if (c < (o.cone ?? 0.6)) continue;
        s += c * 150;
      }
      s += dy * p.team.dir * o.forward - d * 0.12;
      let open = 80;
      let blocked = 0;
      for (const e of opps) {
        open = Math.min(open, dist(e.x, e.y, q.x, q.y));
        const t = ((e.x - p.x) * dx + (e.y - p.y) * dy) / (d * d);
        if (t > 0.05 && t < 0.95 && dist(p.x + dx * t, p.y + dy * t, e.x, e.y) < 10) blocked++;
      }
      s += Math.min(open, 60) * 0.8 - blocked * 50;
      if (s > bestS) {
        bestS = s;
        best = q;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- ball

  private updateBall(dt: number): void {
    const b = this.ball;
    if (b.owner) return;
    if (b.atHuman && b.atT > 0) {
      b.atT -= dt;
      const sp = Math.hypot(b.vx, b.vy);
      const d = b.atHuman.device;
      if (sp > 80) {
        const ux = b.vx / sp;
        const uy = b.vy / sp;
        const lateral = d.x * -uy + d.y * ux;
        const along = d.x * ux + d.y * uy;
        b.vx += -uy * lateral * 320 * dt;
        b.vy += ux * lateral * 320 * dt;
        if (along < -0.4) b.vz += 260 * -along * dt;
        else if (along > 0.4 && b.z > 0) b.vz -= 200 * along * dt;
      }
    }
    const bounce = b.integrate(dt);
    if (bounce > 90) {
      sound.bounce(bounce);
      this.emit('bounce', b.x, b.y, bounce);
    }
    if (this.phase === 'goal') this.keepBallInNet();
    b.x = clamp(b.x, -MARGIN + 4, PITCH_W + MARGIN - 4);
    b.y = clamp(b.y, -MARGIN + 4, PITCH_H + MARGIN - 4);
  }

  private keepBallInNet(): void {
    const b = this.ball;
    if (!this.scorer) return;
    // The net holds the ball: it can't bounce back out over the goal line.
    const inTop = this.scorer.attackGoalY === 0;
    const back = inTop ? -GOAL_DEPTH + 1 : PITCH_H + GOAL_DEPTH - 1;
    const line = inTop ? -1 : PITCH_H + 1;
    if ((inTop && b.y < back) || (!inTop && b.y > back)) {
      b.y = back;
      b.vy *= -0.15;
    }
    if ((inTop && b.y > line) || (!inTop && b.y < line)) {
      b.y = line;
      b.vy = 0;
    }
    if (Math.abs(b.x - CX) > GOAL_HALF - 2) {
      b.x = CX + sign(b.x - CX) * (GOAL_HALF - 2);
      b.vx *= -0.3;
    }
    if (b.z > CROSSBAR - 3) {
      b.z = CROSSBAR - 3;
      b.vz = Math.min(0, b.vz);
    }
  }

  inOwnBox(t: Team, x: number, y: number): boolean {
    return Math.abs(y - t.goalY) < BOX_DEPTH && Math.abs(x - CX) < BOX_HALF;
  }

  private checkPossession(): void {
    const b = this.ball;
    if (b.owner) return;
    let best: Player | null = null;
    let bestD = Infinity;
    let kind: 'keeper' | 'control' | 'header' = 'control';
    for (const p of this.players) {
      if (p.kickCooldown > 0) continue;
      const d = dist(p.x, p.y, b.x, b.y);
      if (p.isGK && this.inOwnBox(p.team, b.x, b.y) && (p.state === 'run' || p.state === 'dive')) {
        const reach = p.state === 'dive' ? 10 : 7;
        if (d < reach && b.z < CROSSBAR + 4 && d < bestD) {
          best = p;
          bestD = d;
          kind = 'keeper';
        }
      } else if (p.state === 'run') {
        if (d < 7 && b.z < 5 && d < bestD) {
          best = p;
          bestD = d;
          kind = 'control';
        } else if (d < 8 && b.z >= 5 && b.z < 17 && d < bestD) {
          best = p;
          bestD = d;
          kind = 'header';
        }
      }
    }
    if (!best) return;
    if (kind === 'keeper') this.keeperTouch(best);
    else if (kind === 'header') this.header(best);
    else this.control(best);
  }

  private control(p: Player): void {
    const b = this.ball;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 400) {
      // Too hot to handle: it ricochets off the player.
      b.vx = -b.vx * 0.25 + rand(-60, 60);
      b.vy = -b.vy * 0.25 + rand(-60, 60);
      b.lastTouch = p;
      b.receiver = null;
      b.atHuman = null;
      p.kickCooldown = 0.25;
      sound.kick(120);
      return;
    }
    b.owner = p;
    b.lastTouch = p;
    b.receiver = null;
    b.atHuman = null;
    p.aiTimer = rand(0.15, 0.35) * p.team.tuning.reaction;
    const h = p.human;
    if (h && h.aBuffer > 0) {
      if (h.device.a) {
        h.charging = true;
        h.charge = 0;
      } else {
        // Tapped kick just before the ball arrived: first-time shot or pass.
        h.aBuffer = 0;
        if (dist(p.x, p.y, CX, p.team.attackGoalY) < 220) {
          const [ax, ay] = this.aimAssist(p, p.fx, p.fy);
          this.shoot(p, ax, ay, 0.6, h);
        } else {
          this.passDirection(p, p.fx, p.fy, h);
        }
      }
    }
  }

  private header(p: Player): void {
    const h = p.human;
    let fx: number;
    let fy: number;
    let v = 250;
    if (h) {
      [fx, fy] = this.aimAssist(p, p.fx, p.fy);
      if (h.aBuffer > 0) v = 330;
    } else if (p.team.ny(p.y) > 0.7) {
      const err = p.team.tuning.shotError * 40;
      [fx, fy] = norm(CX + rand(-GOAL_HALF, GOAL_HALF) * 0.7 + rand(-err, err) - p.x, p.team.attackGoalY - p.y);
    } else {
      [fx, fy] = norm(rand(-0.5, 0.5), p.team.dir);
    }
    this.kick(p, fx * v, fy * v, 50, h);
  }

  private keeperTouch(p: Player): void {
    const b = this.ball;
    const sp = Math.hypot(b.vx, b.vy);
    const skill = p.team.tuning.keeper + p.team.data.rating * 0.01;
    const chance = sp < 180 ? 0.97 : clamp(skill - (sp - 180) / 450, 0.2, 0.95);
    if (Math.random() < chance) {
      b.owner = p;
      b.lastTouch = p;
      b.receiver = null;
      b.atHuman = null;
      p.holding = true;
      p.aiTimer = rand(0.8, 1.3);
      sound.catchBall();
      this.emit('save', b.x, b.y, sp);
    } else {
      // Parried
      b.vx = -b.vx * 0.35 + rand(-90, 90);
      b.vy = -b.vy * 0.35 + rand(-40, 40);
      b.vz = 60;
      b.lastTouch = p;
      b.receiver = null;
      b.atHuman = null;
      p.kickCooldown = 0.4;
      sound.kick(200);
      this.emit('save', b.x, b.y, sp);
    }
  }

  private checkSteals(): void {
    const b = this.ball;
    const o = b.owner;
    if (!o || o.holding) return;
    for (const q of this.other(o.team).players) {
      if (q.state !== 'run' || q.stealCooldown > 0 || q.kickCooldown > 0) continue;
      if (dist(q.x, q.y, b.x, b.y) > 6.5) continue;
      const base = q.human ? 0.3 : q.team.tuning.steal;
      const chance = base * (q.team.speedMul / o.team.speedMul);
      q.stealCooldown = 0.1;
      if (Math.random() < chance) {
        o.stealCooldown = 0.5;
        o.kickCooldown = 0.4;
        if (o.human) o.human.charging = false;
        b.owner = q;
        b.lastTouch = q;
        b.receiver = null;
        q.aiTimer = rand(0.2, 0.4) * q.team.tuning.reaction;
        sound.tackle();
        this.emit('tackle', b.x, b.y);
        return;
      }
    }
  }

  private checkBallOut(): void {
    const b = this.ball;
    if (b.y < 0 && b.py >= 0) this.crossGoalLine(0, -1);
    else if (b.y > PITCH_H && b.py <= PITCH_H) this.crossGoalLine(PITCH_H, 1);
    else if (b.x < 0 || b.x > PITCH_W) this.throwInFor(b.x < 0 ? 0 : PITCH_W);
  }

  private crossGoalLine(lineY: number, s: number): void {
    const b = this.ball;
    const t = (lineY - b.py) / (b.y - b.py || 1);
    const xAt = b.px + (b.x - b.px) * t;
    const left = CX - GOAL_HALF;
    const right = CX + GOAL_HALF;
    const bounceBack = (k: number) => {
      b.owner = null;
      b.y = lineY - s;
      b.vy = -b.vy * k;
      sound.post();
      this.emit('post', b.x, lineY, Math.abs(b.vy));
    };
    if (b.z < CROSSBAR && (Math.abs(xAt - left) < 2 || Math.abs(xAt - right) < 2)) {
      bounceBack(0.6);
      const post = xAt < CX ? left : right;
      b.vx += (xAt < post ? -1 : 1) * 30;
      return;
    }
    if (Math.abs(xAt - CX) < GOAL_HALF) {
      if (b.z < CROSSBAR) {
        this.goalScored(this.teams.find((tm) => tm.attackGoalY === lineY)!);
        return;
      }
      if (b.z < CROSSBAR + 3) {
        bounceBack(0.5);
        b.vz = Math.abs(b.vz) * 0.3 + 30;
        return;
      }
    }
    const defending = this.teams.find((tm) => tm.goalY === lineY)!;
    const attacking = this.other(defending);
    b.owner = null;
    if (b.lastTouch && b.lastTouch.team === defending) {
      this.startRestart('corner', attacking, xAt < CX ? 2 : PITCH_W - 2, lineY === 0 ? 2 : PITCH_H - 2);
    } else {
      this.startRestart('goalkick', defending, CX + (xAt < CX ? -1 : 1) * SIX_HALF * 0.5, lineY - s * SIX_DEPTH);
    }
  }

  private throwInFor(lineX: number): void {
    const b = this.ball;
    const last = b.lastTouch;
    const team = last ? this.other(last.team) : this.teams[0];
    this.startRestart('throwin', team, lineX, clamp(b.y, 6, PITCH_H - 6));
  }

  private goalScored(t: Team): void {
    t.score++;
    this.scorer = t;
    this.emit('goal', this.ball.x, this.ball.y, Math.hypot(this.ball.vx, this.ball.vy));
    this.phase = 'goal';
    this.phaseT = 3;
    this.restart = null;
    this.ball.owner = null;
    this.ball.atHuman = null;
    this.nextKickoff = this.other(t);
    this.showBanner('GOAL!', 3, true);
    sound.goal();
  }

  // ---------------------------------------------------------------- AI support

  private computeChasers(): void {
    const b = this.ball;
    for (const t of this.teams) {
      let c: Player | null = null;
      if (this.phase === 'play' && !(b.owner && (b.owner.team === t || b.owner.holding))) {
        if (!b.owner && b.receiver && b.receiver.team === t) {
          c = b.receiver.human ? null : b.receiver;
        } else {
          const px = b.x + b.vx * 0.25;
          const py = b.y + b.vy * 0.25;
          c = this.nearest(t.players.filter((p) => !p.isGK && !p.human && p.state === 'run'), px, py);
          if (c && t.humans.length) {
            // With people on the team, AI teammates only chase when clearly closer.
            let hd = Infinity;
            for (const h of t.humans) if (h.player) hd = Math.min(hd, dist(h.player.x, h.player.y, px, py));
            if (dist(c.x, c.y, px, py) > hd - 40) c = null;
          }
        }
      }
      this.chasers.set(t, c);
    }
  }

  chaserOf(t: Team): Player | null {
    return this.chasers.get(t) ?? null;
  }

  private updateCamera(dt: number): void {
    const b = this.ball;
    const tx = b.x + b.vx * 0.3;
    const ty = b.y - b.z + b.vy * 0.3;
    const k = 1 - Math.exp(-5 * dt);
    this.camX += (tx - this.camX) * k;
    this.camY += (ty - this.camY) * k;
    this.camX = clamp(this.camX, VIEW_W / 2 - MARGIN, PITCH_W + MARGIN - VIEW_W / 2);
    this.camY = clamp(this.camY, VIEW_H / 2 - MARGIN, PITCH_H + MARGIN - VIEW_H / 2);
  }
}

