import {
  BASE_SPEED, BOX_DEPTH, BOX_HALF, CROSSBAR, CX, CY, GOAL_DEPTH, GOAL_HALF,
  GRAVITY, AIR_K, ROLL_K, HUMAN_COLORS, MARGIN, PITCH_H, PITCH_W, SIX_DEPTH, SIX_HALF, VIEW_H, VIEW_W,
} from '../core/constants';
import { sound } from '../core/audio';
import type { Device } from '../core/input';
import { clamp, dist, norm, pick, rand, sign } from '../core/math';
import { SPONSORS } from '../data/sponsors';
import { awayKit, homeKit, type TeamData } from '../data/teams';
import { aiControl, aiRestartKick } from './ai';
import { squadNames } from '../data/names';
import type { Scheme } from '../core/input';
import { Ball, Human, Player, Team, type Action, type Role, type Tuning } from './entities';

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
  /** A teammate asked to come short for a quick pass. */
  called: Player | null;
}

/** A set piece just taken: if it goes straight out untouched, it is taken again. */
interface Retake {
  type: RestartType;
  team: Team;
  x: number;
  y: number;
  taker: Player;
  t: number;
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
  /** Button layout. Defaults to modern. */
  scheme?: Scheme;
}

/** Things that happened this step, for visual effects to react to. */
export interface MatchEvent {
  type:
    | 'kick' | 'tackle' | 'post' | 'goal' | 'save' | 'bounce'
    // Match flow, for the commentators.
    | 'kickoff' | 'restart' | 'miss' | 'retake' | 'halftime' | 'fulltime'
    // Play by play, for the commentators.
    | 'shot' | 'pass' | 'through' | 'lob' | 'header' | 'possess' | 'chance';
  x: number;
  y: number;
  power: number;
  team?: Team;
  restart?: RestartType;
  /** The player who did it, and for passes the one it was meant for. */
  player?: Player;
  other?: Player;
}

export interface PassOptions {
  dirX?: number;
  dirY?: number;
  cone?: number;
  minDist?: number;
  maxDist: number;
  /** Bonus per pixel the target is further up the pitch. */
  forward: number;
  /** A person's pass: the stick direction matters most, so passes go where they point. */
  assist?: boolean;
}

export const LEVELS: readonly Tuning[] = [
  { name: 'EASY', speed: 0.76, shotError: 0.75, steal: 0.04, slideRate: 0.12, keeper: 0.62, reaction: 2.0, passiness: 0.15, dodge: 0.3 },
  { name: 'NORMAL', speed: 0.84, shotError: 0.5, steal: 0.07, slideRate: 0.35, keeper: 0.74, reaction: 1.45, passiness: 0.25, dodge: 0.55 },
  { name: 'HARD', speed: 0.92, shotError: 0.3, steal: 0.12, slideRate: 0.8, keeper: 0.85, reaction: 1.0, passiness: 0.32, dodge: 0.95 },
];

/** The computer teammates of people: helpful, with a good keeper, whatever the CPU level. */
export const TEAMMATES: Tuning = { name: 'TEAMMATES', speed: 0.9, shotError: 0.35, steal: 0.11, slideRate: 0.5, keeper: 0.86, reaction: 1.1, passiness: 0.3, dodge: 0.8 };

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
/** How close a player has to be to take a loose ball. People get a little extra help. */
const REACH_HUMAN = 10;
const REACH_CPU = 8;
const REACH_RECEIVER = 12;
/** A pass going faster than this can only be cut out by a player right in its path. */
const TRAP_SPEED = 260;
const SPRINT = 1.3;
const FINESSE = 0.75;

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
  /** Today's (made-up) match sponsor. */
  readonly sponsor = pick(SPONSORS);
  /** Optional listener for every event (the commentators use it). */
  onEvent: ((e: MatchEvent) => void) | null = null;
  private retake: Retake | null = null;
  readonly scheme: Scheme;
  /** Who was on the ball when the "chance" call was last made. */
  private chanceFor: Player | null = null;
  private kickoffFirst: Team;
  private nextKickoff: Team;
  private chasers = new Map<Team, Player | null>();

  constructor(readonly cfg: MatchConfig) {
    this.scheme = cfg.scheme ?? 'modern';
    const hk = homeKit(cfg.home);
    const ak = awayKit(cfg.away, hk);
    const hasHumans = (s: number) => cfg.humans.some((h) => h.side === s);
    // Teams with people on them get helpful AI teammates; CPU teams use the chosen level.
    const tuning = (s: number) => (hasHumans(s) ? TEAMMATES : (LEVELS[cfg.level] ?? LEVELS[1]));
    this.teams = [new Team(0, cfg.home, hk, 1, tuning(0)), new Team(1, cfg.away, ak, -1, tuning(1))];
    for (const t of this.teams) {
      const names = squadNames(t.data.name);
      FORMATION.forEach((f, i) => {
        const p = new Player(t, i, f.role, f.x, f.n, pick(SKINS), pick(HAIRS));
        p.name = names[i];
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

  private emit(type: MatchEvent['type'], x: number, y: number, power = 0, extra: Partial<MatchEvent> = {}): void {
    const e: MatchEvent = { type, x, y, power, ...extra };
    if (this.events.length < 64) this.events.push(e);
    this.onEvent?.(e);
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
      h.bufferT -= dt;
      if (h.bufferT <= 0) h.buffered = null;
      h.tackleCooldown -= dt;
      const moving = Math.hypot(h.device.x, h.device.y) > 0.25;
      h.sprinting = h.device.sprint && moving && h.stamina > 0.02 && this.phase === 'play';
      h.stamina = clamp(h.stamina + (h.sprinting ? -0.22 : 0.12) * dt, 0, 1);
    }
    const running = this.phase === 'play' || (this.phase === 'restart' && this.restart?.type !== 'kickoff');
    if (running) this.clock += dt;
    if (this.retake) {
      this.retake.t -= dt;
      if (this.retake.t <= 0 || this.phase !== 'play' || this.ball.lastTouch !== this.retake.taker) this.retake = null;
    }

    this.computeChasers();
    if (this.phase === 'restart') this.updateRestart(dt);
    this.updatePlayers(dt);
    this.updateBall(dt);
    if (this.phase === 'play') {
      this.checkPossession();
      this.checkSteals();
      this.checkBallOut();
      this.checkChance();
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
    this.emit(this.half === 1 ? 'halftime' : 'fulltime', CX, CY);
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
    this.restart = { type: 'kickoff', team, x: CX, y: CY, fx, fy, taker, ready: true, t: 0, readyT: 0, aiDelay: 1.2, called: null };
    this.phase = 'restart';
    this.nextKickoff = this.other(team);
    this.retake = null;
    sound.whistle();
    this.emit('kickoff', CX, CY, 0, { team });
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

  private startRestart(type: RestartType, team: Team, x: number, y: number, retake = false): void {
    const b = this.ball;
    this.retake = null;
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
    this.restart = { type, team, x, y, fx, fy, taker, ready: false, t: 0, readyT: 0, aiDelay: rand(0.6, 1.2) * team.tuning.reaction, called: null };
    this.phase = 'restart';
    const label = { throwin: 'THROW-IN', corner: 'CORNER', goalkick: 'GOAL KICK', kickoff: 'KICK OFF' }[type];
    this.showBanner(retake ? `${label}: TAKE IT AGAIN` : label, retake ? 2 : 1.4);
    sound.whistle();
    this.emit(retake ? 'retake' : 'restart', x, y, 0, { team, restart: type });
  }

  /** Asks the nearest computer-controlled teammate to come short for a quick pass. */
  callTeammate(r: Restart): void {
    if (r.type !== 'throwin' && r.type !== 'corner') return;
    const q = this.nearest(r.team.players.filter((p) => p !== r.taker && !p.isGK && !p.human && p !== r.called), r.x, r.y);
    if (!q) return;
    r.called = q;
    sound.blip();
  }

  /** Where a called teammate stands: close to the taker, a little up the pitch. */
  shortSpot(r: Restart): [number, number] {
    const t = r.team;
    if (r.type === 'throwin') return [r.x + r.fx * 38, clamp(r.y + t.dir * 26, 24, PITCH_H - 24)];
    // Corner: along the goal line towards the middle, a step infield.
    return [r.x + (r.x < CX ? 1 : -1) * 44, r.y - t.dir * 26];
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
    if (p.human?.sprinting) s *= SPRINT;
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
      p.runT -= dt;
      p.pressT -= dt;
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
        // Set-piece takers and keepers with the ball in their hands can't be pushed around.
        if (!a.locked && !a.holding) {
          a.x -= nx * push;
          a.y -= ny * push;
        }
        if (!b.locked && !b.holding) {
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
      // Set-piece takers can only aim into the pitch, so the ball can't go straight out.
      if (!mustFaceIn || fx * r.fx + fy * r.fy > 0.45) {
        p.fx = fx;
        p.fy = fy;
      }
    }

    if (!p.locked) {
      const receiving = b.receiver === p && !b.owner && this.phase === 'play';
      if (receiving) {
        // A pass is on its way: run to meet it. The stick only nudges the run, so a
        // player still holding the direction they passed in doesn't run away from the ball.
        const [tx, ty] = this.meetPoint(p);
        const s = this.speedOf(p);
        const dd = dist(p.x, p.y, tx, ty);
        let mx = dd > 3 ? (tx - p.x) / dd : 0;
        let my = dd > 3 ? (ty - p.y) / dd : 0;
        mx += ix * 0.35;
        my += iy * 0.35;
        const ml = Math.hypot(mx, my);
        const k = ml > 1 ? 1 / ml : 1;
        p.dvx = mx * k * s * Math.min(1, dd / 12 + 0.35);
        p.dvy = my * k * s * Math.min(1, dd / 12 + 0.35);
      } else if (this.scheme === 'modern' && d.a && b.owner !== p && this.phase === 'play' && p.state === 'run') {
        // Holding pass without the ball: chase the ball automatically.
        const t = b.owner ? 0.25 : Math.min(dist(p.x, p.y, b.x, b.y) / 200, 0.8);
        const [tx, ty] = b.owner || b.lofted || b.z > 4 ? (b.owner ? [b.x + b.vx * t, b.y + b.vy * t] : b.landing()) : [b.x + b.vx * t, b.y + b.vy * t];
        this.runTo(p, tx, ty, 1);
      } else {
        const s = this.speedOf(p);
        p.dvx = ix * s;
        p.dvy = iy * s;
      }
    }

    this.flickSwitch(h);
    if (this.scheme === 'modern') {
      this.modernActions(h, p, dt);
      return;
    }

    if (b.owner === p) {
      const r = this.restart;
      if (p.locked && r && (r.type === 'throwin' || r.type === 'corner')) {
        this.humanSetPiece(h, p, r, dt);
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

  /**
   * The modern layout. With the ball: pass, shoot, lob/cross and through ball, each
   * powered by how long it is held, plus "make a run". Without it: slide, standing
   * tackle, change player and a teammate press. Holding pass chases the ball (see above).
   */
  private modernActions(h: Human, p: Player, dt: number): void {
    const d = h.device;
    const b = this.ball;
    const r = this.restart;
    const pressed: Action | null = d.xPressed ? 'shoot' : d.aPressed ? 'pass' : d.bPressed ? 'lob' : d.yPressed ? 'through' : null;
    if (b.owner === p) {
      if (p.locked && r && (r.type === 'throwin' || r.type === 'corner')) {
        this.humanSetPiece(h, p, r, dt);
        return;
      }
      if (pressed && !h.action) {
        h.action = pressed;
        h.charge = 0;
        h.charging = true;
      }
      if (h.action) {
        const held = { pass: d.a, shoot: d.x2, lob: d.b, through: d.y2 }[h.action];
        if (held && h.charge < MAX_CHARGE) h.charge += dt;
        else this.modernRelease(h, p);
      }
      if (b.owner === p && d.swPressed) this.callRun(p);
      return;
    }
    h.action = null;
    h.charging = false;
    if (pressed) {
      // Remembered briefly: pressing just before the ball arrives is a first-time kick.
      h.buffered = pressed;
      h.bufferT = 0.3;
    }
    if (p.locked || p.state !== 'run') return;
    if (d.xPressed && this.canSlide(p)) this.startSlide(p);
    else if (d.bPressed && b.owner && b.owner.team !== p.team) this.standingTackle(p, h);
    if (d.swPressed) this.switchPlayer(h);
    if (d.mod && this.phase === 'play' && b.owner && b.owner.team !== p.team) this.teamPress(p);
  }

  /** The stick direction if it is pushed, otherwise the way the player faces. */
  private aimOf(h: Human, p: Player): [number, number] {
    const d = h.device;
    return Math.hypot(d.x, d.y) > 0.3 ? norm(d.x, d.y) : [p.fx, p.fy];
  }

  private modernRelease(h: Human, p: Player): void {
    const a = h.action;
    h.action = null;
    h.charging = false;
    if (!a || this.ball.owner !== p) return;
    this.modernKick(h, p, a, clamp(h.charge / MAX_CHARGE, 0, 1));
  }

  private modernKick(h: Human, p: Player, a: Action, power: number): void {
    const [dx, dy] = this.aimOf(h, p);
    switch (a) {
      case 'pass':
        this.assistedPass(p, dx, dy, power, h);
        break;
      case 'through':
        this.throughBall(p, dx, dy, power, h);
        break;
      case 'lob':
        p.fx = dx;
        p.fy = dy;
        this.humanLob(p, h);
        break;
      case 'shoot':
        if (h.device.mod) this.finesseShot(p, dx, dy, h);
        else {
          const [ax, ay] = this.aimAssist(p, dx, dy);
          this.shoot(p, ax, ay, power, h);
        }
        break;
    }
  }

  /** The teammate a pass in this direction would go to (also drawn as a marker). */
  passTarget(p: Player, dx: number, dy: number): Player | null {
    return this.findPassTarget(p, { dirX: dx, dirY: dy, cone: 0.3, maxDist: 360, forward: 0, assist: true });
  }

  /** Where a person's pass would go right now, for the on-screen marker. */
  previewPass(h: Human): Player | null {
    const p = h.player;
    if (!p || this.ball.owner !== p || p.holding) return null;
    const [dx, dy] = this.aimOf(h, p);
    return this.passTarget(p, dx, dy);
  }

  /** Aim assist: goes to the teammate nearest the stick direction. Holding adds pace. */
  assistedPass(p: Player, dx: number, dy: number, power: number, h: Human | null = null): void {
    const q = this.passTarget(p, dx, dy);
    if (q) this.passTo(p, q, h, power * 120);
    else this.kick(p, dx * (200 + power * 200), dy * (200 + power * 200), 0, h);
  }

  /** A pass into space ahead of a teammate, who runs on to it. */
  throughBall(p: Player, dx: number, dy: number, power: number, h: Human | null = null): void {
    const t = p.team;
    const q = this.findPassTarget(p, { dirX: dx, dirY: dy, cone: 0.25, maxDist: 380, forward: 0.8, assist: true });
    if (!q) {
      this.assistedPass(p, dx, dy, power, h);
      return;
    }
    const lead = 55 + power * 60;
    // Into the space between the receiver and goal, nudged the way the stick points.
    const [gx, gy] = norm(CX - q.x, t.attackGoalY - q.y);
    const tx = clamp(q.x + (gx * 0.6 + dx * 0.4) * lead, 10, PITCH_W - 10);
    const ty = clamp(q.y + (gy * 0.6 + dy * 0.4) * lead, 10, PITCH_H - 10);
    const d = dist(p.x, p.y, tx, ty);
    const v = clamp(ROLL_K * d + 55, 150, 420);
    const [nx, ny] = norm(tx - p.x, ty - p.y);
    q.runT = 1.6;
    this.kick(p, nx * v, ny * v, 0, h, q);
    this.emit('through', p.x, p.y, v, { team: t, player: p, other: q });
  }

  /** A placed, curling shot at the far corner: slower but accurate. */
  finesseShot(p: Player, dx: number, dy: number, h: Human | null = null): void {
    const t = p.team;
    const gy = t.attackGoalY;
    if ((gy - p.y) * t.dir <= 0 || dy * t.dir <= 0) {
      this.shoot(p, dx, dy, 0.5, h);
      return;
    }
    // Far post from where the stick points, so it can be steered to either corner.
    const xAim = p.x + (dx / dy) * (gy - p.y);
    const side = xAim >= CX ? 1 : -1;
    const postX = CX + side * (GOAL_HALF - 5);
    const v = (300 + 200 * 0.6) * FINESSE;
    const d = dist(p.x, p.y, postX, gy);
    const T = d / v;
    const bend = 18;
    // Start aimed wide of the post and curl it back in.
    const [nx, ny] = norm(postX + side * bend - p.x, gy - p.y);
    this.kick(p, nx * v, ny * v, 35 + rand(0, 10), h);
    const b = this.ball;
    // Sideways pull back towards the goal: the sign depends on which way the ball travels.
    b.curl = (side * Math.sign(ny) * 2 * bend) / (T * T);
    b.curlT = T;
    this.emit('shot', p.x, p.y, v, { team: t, player: p });
  }

  /** Lunge at the ball carrier: a good chance to win it, but a short wait before trying again. */
  private standingTackle(p: Player, h: Human): void {
    if (h.tackleCooldown > 0) return;
    h.tackleCooldown = 0.6;
    const b = this.ball;
    const o = b.owner;
    if (!o || o.holding) return;
    const [nx, ny] = norm(b.x - p.x, b.y - p.y);
    p.vx = nx * 170;
    p.vy = ny * 170;
    p.fx = nx;
    p.fy = ny;
    if (dist(p.x, p.y, b.x, b.y) < 18 && Math.random() < 0.6) this.winBall(p, o);
    else sound.tackle();
  }

  /** Teammate press: the nearest computer teammate also goes for the ball. */
  private teamPress(p: Player): void {
    const b = this.ball;
    const q = this.nearest(p.team.players.filter((o) => o !== p && !o.isGK && !o.human && o.state === 'run' && this.chaserOf(p.team) !== o), b.x, b.y);
    if (q) q.pressT = 0.3;
  }

  /** "Make a run": the most useful forward sprints in behind the defence. */
  private callRun(p: Player): void {
    const t = p.team;
    const ahead = t.players.filter((o) => o !== p && !o.isGK && !o.human && (o.y - p.y) * t.dir > -20);
    const q = this.nearest(ahead.filter((o) => o.role === 'FWD'), p.x, p.y) ?? this.nearest(ahead, p.x, p.y);
    if (q) q.runT = 2;
  }

  /** Right-stick flick: switch to the teammate in that direction. */
  private flickSwitch(h: Human): void {
    const d = h.device;
    const m = Math.hypot(d.rx, d.ry);
    if (m < 0.3) h.flickReady = true;
    if (m < 0.6 || !h.flickReady || !h.player || this.ball.owner === h.player) return;
    h.flickReady = false;
    const p = h.player;
    const ux = d.rx / m;
    const uy = d.ry / m;
    let best: Player | null = null;
    let bs = -Infinity;
    for (const q of h.team.players) {
      if (q === p || q.isGK || q.human || q.state !== 'run') continue;
      const dd = dist(p.x, p.y, q.x, q.y);
      const c = ((q.x - p.x) * ux + (q.y - p.y) * uy) / (dd || 1);
      if (c < 0.5) continue;
      const s = c * 200 - dd * 0.5;
      if (s > bs) {
        bs = s;
        best = q;
      }
    }
    if (best) this.assignHuman(h, best);
  }

  /**
   * Throw-ins and corners: tap kick for a short pass or throw to the teammate you face,
   * hold kick for a long one (longer hold = further), and Switch calls a teammate over.
   */
  private humanSetPiece(h: Human, p: Player, r: Restart, dt: number): void {
    const d = h.device;
    const modern = this.scheme === 'modern';
    if (modern ? d.swPressed : d.bPressed) this.callTeammate(r);
    if (modern && (d.bPressed || d.xPressed)) {
      // Lob / shoot: the long throw, or a cross into the box.
      const power = d.xPressed ? 1 : 0.5;
      if (r.type === 'throwin') this.throwIn(p, true, h, power);
      else this.cornerCross(p, power, h);
      return;
    }
    if (d.aPressed) {
      h.charging = true;
      h.charge = 0;
    }
    if (!h.charging) return;
    if (d.a && h.charge < MAX_CHARGE) {
      h.charge += dt;
      return;
    }
    h.charging = false;
    const long = h.charge >= TAP_TIME;
    const power = clamp((h.charge - TAP_TIME) / (MAX_CHARGE - TAP_TIME), 0, 1);
    const q = r.called;
    const toCalled = q && q.state === 'run' && dist(q.x, q.y, p.x, p.y) < 120 ? norm(q.x - p.x, q.y - p.y) : null;
    const facesCalled = toCalled && toCalled[0] * p.fx + toCalled[1] * p.fy > 0.3;
    if (r.type === 'throwin') {
      if (!long && q && facesCalled) this.throwTo(p, q, h);
      else this.throwIn(p, long, h, power);
    } else if (long) {
      this.cornerCross(p, power, h);
    } else if (q && facesCalled) {
      this.passTo(p, q, h);
    } else {
      this.passDirection(p, p.fx, p.fy, h);
    }
  }

  /** Where a player should run to collect the ball: where it lands, or where it is rolling to. */
  meetPoint(p: Player): [number, number] {
    const b = this.ball;
    if (b.lofted || b.z > 4) return b.landing();
    const t = Math.min(dist(p.x, p.y, b.x, b.y) / 200, 0.8);
    return [b.x + b.vx * t, b.y + b.vy * t];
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
    b.lofted = false;
    b.curl = 0;
    b.curlT = 0;
    // The press that made this kick must not also count as a first-time kick on arrival.
    if (h) h.aBuffer = 0;
    p.kickCooldown = 0.3;
    sound.kick(Math.hypot(vx, vy));
    this.emit('kick', b.x, b.y, Math.hypot(vx, vy), { team: p.team });
    const r = this.restart;
    if (this.phase === 'restart' && r) {
      if (r.type === 'throwin' || r.type === 'corner') {
        this.retake = { type: r.type, team: r.team, x: r.x, y: r.y, taker: p, t: 2.5 };
        // The taker stands off the pitch with the ball held in front of him, so an angled
        // throw or corner would start outside the line and be called out at once.
        b.x = clamp(b.x, 1, PITCH_W - 1);
        b.y = clamp(b.y, 1, PITCH_H - 1);
      }
      if (r.type === 'throwin') {
        // A throw always goes some way into the pitch, and the stick can't bend it back out.
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > 0 && (b.vx / sp) * r.fx < 0.35) {
          b.vx = r.fx * 0.35 * sp;
          b.vy = (b.vy < 0 ? -1 : 1) * Math.sqrt(1 - 0.35 * 0.35) * sp;
        }
        b.atHuman = null;
        b.atT = 0;
      }
      this.phase = 'play';
      this.restart = null;
    }
    // Pass-and-follow: control jumps to the player receiving the pass.
    if (h && receiver && !receiver.isGK && receiver.team === h.team && !receiver.human) this.assignHuman(h, receiver);
  }

  passTo(p: Player, q: Player, h: Human | null = null, extra = 0): void {
    const d0 = dist(p.x, p.y, q.x, q.y);
    const lead = (d0 / 260) * 0.7;
    const tx = q.x + q.vx * lead;
    const ty = q.y + q.vy * lead;
    const d = dist(p.x, p.y, tx, ty);
    if (d > 250) {
      this.lobTo(p, tx, ty, h, q);
      return;
    }
    // Fast enough to still be rolling firmly when it reaches the receiver.
    const v = clamp(ROLL_K * d + 115 + extra, 160, 450);
    const [nx, ny] = norm(tx - p.x, ty - p.y);
    this.kick(p, nx * v, ny * v, 0, h, q);
    this.emit('pass', p.x, p.y, v, { team: p.team, player: p, other: q });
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
    this.emit('shot', p.x, p.y, v, { team: p.team, player: p });
  }

  /**
   * A chipped ball. It is "lofted" until it first lands: only the intended
   * teammate (and a keeper in his box) can reach it, so opponents can't just
   * pluck it out of the air. Without a named target, the teammate nearest the
   * landing spot becomes the receiver.
   */
  lobTo(p: Player, tx: number, ty: number, h: Human | null = null, q: Player | null = null): void {
    const d = Math.max(20, dist(p.x, p.y, tx, ty));
    const vz = clamp(100 + d * 0.4, 140, 270);
    const T = (2 * vz) / GRAVITY;
    const v = ((d * AIR_K) / (1 - Math.exp(-AIR_K * T))) * 0.9;
    const [nx, ny] = norm(tx - p.x, ty - p.y);
    if (!q) {
      const lx = p.x + nx * d * 0.9;
      const ly = p.y + ny * d * 0.9;
      const near = this.nearest(p.team.players.filter((o) => o !== p && !o.isGK && o.state === 'run'), lx, ly);
      if (near && dist(near.x, near.y, lx, ly) < 90) q = near;
    }
    this.kick(p, nx * v, ny * v, vz, h, q);
    this.ball.lofted = true;
    this.emit('lob', p.x, p.y, v, { team: p.team, player: p, other: q ?? undefined });
  }

  /** A short throw at a teammate's feet. */
  throwTo(p: Player, q: Player, h: Human | null = null): void {
    this.ball.z = 8;
    const d = dist(p.x, p.y, q.x, q.y);
    const v = clamp(ROLL_K * d + 70, 110, 300);
    const [nx, ny] = norm(q.x - p.x, q.y - p.y);
    this.kick(p, nx * v, ny * v, 30, h, q);
  }

  throwIn(p: Player, long: boolean, h: Human | null = null, power = 0.5): void {
    this.ball.z = 8;
    if (long) {
      const d = 100 + power * 90;
      this.lobTo(p, p.x + p.fx * d, p.y + p.fy * d, h);
      return;
    }
    const q = this.findPassTarget(p, { dirX: p.fx, dirY: p.fy, cone: 0.4, maxDist: 180, forward: 0 });
    if (q) this.throwTo(p, q, h);
    else this.kick(p, p.fx * 180, p.fy * 180, 30, h);
  }

  /** A corner swung into the box: a soft one drops at the near post, a hard one at the far post. */
  cornerCross(p: Player, power: number, h: Human | null = null): void {
    const t = p.team;
    const near = p.x < CX ? -1 : 1;
    const x = CX + near * (30 - power * 60) + rand(-8, 8);
    const y = t.attackGoalY - t.dir * rand(28, 52);
    this.lobTo(p, x, y, h);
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
        this.emit('tackle', b.x, b.y, 0, { team: p.team, player: p, other: o ?? undefined });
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
        s += c * (o.assist ? 260 : 150);
      }
      s += dy * p.team.dir * o.forward - d * (o.assist ? 0.22 : 0.12);
      let open = 80;
      let blocked = 0;
      for (const e of opps) {
        open = Math.min(open, dist(e.x, e.y, q.x, q.y));
        const t = ((e.x - p.x) * dx + (e.y - p.y) * dy) / (d * d);
        if (t > 0.05 && t < 0.95 && dist(p.x + dx * t, p.y + dy * t, e.x, e.y) < 10) blocked++;
      }
      s += o.assist ? Math.min(open, 40) * 0.4 - blocked * 20 : Math.min(open, 60) * 0.8 - blocked * 50;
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
    if (b.owner) {
      b.lofted = false;
      return;
    }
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
    if (b.curlT > 0) {
      // Finesse shot: bend sideways, across the direction of travel.
      b.curlT -= dt;
      const sp = Math.hypot(b.vx, b.vy) || 1;
      const [vx, vy] = [b.vx, b.vy];
      b.vx += (-vy / sp) * b.curl * dt;
      b.vy += (vx / sp) * b.curl * dt;
    }
    const bounce = b.integrate(dt);
    if (b.lofted && b.z <= 0) b.lofted = false;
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
        const receiver = b.receiver === p;
        // A chipped ball can only be met by the player it was meant for, until it lands.
        if (b.lofted && !receiver) continue;
        let reach = receiver ? REACH_RECEIVER : p.human ? REACH_HUMAN : REACH_CPU;
        // A firm pass flying past is hard to cut out: only if it comes straight at you.
        if (!receiver && b.receiver && Math.hypot(b.vx, b.vy) > TRAP_SPEED) reach = 4.5;
        const low = receiver ? 7 : 5;
        if (d < reach && b.z < low && d < bestD) {
          best = p;
          bestD = d;
          kind = 'control';
        } else if (d < reach && b.z >= low && b.z < 17 && d < bestD) {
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
    const prev = b.lastTouch;
    b.owner = p;
    b.lastTouch = p;
    b.receiver = null;
    b.atHuman = null;
    p.aiTimer = rand(0.15, 0.35) * p.team.tuning.reaction;
    if (!prev || prev.team !== p.team || prev !== p) this.emit('possess', p.x, p.y, 0, { team: p.team, player: p, other: prev ?? undefined });
    const h = p.human;
    if (h && this.scheme === 'modern') {
      if (h.buffered) {
        const a = h.buffered;
        h.buffered = null;
        const held = { pass: h.device.a, shoot: h.device.x2, lob: h.device.b, through: h.device.y2 }[a];
        if (held) {
          // Still holding: carry on charging it.
          h.action = a;
          h.charging = true;
          h.charge = 0;
        } else {
          this.modernKick(h, p, a, 0.5); // first time
        }
      }
      return;
    }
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
      if (dist(p.x, p.y, CX, p.team.attackGoalY) < 140 && (p.team.attackGoalY - p.y) * p.team.dir > 0) {
        // Near goal, a header from a cross goes towards the goal by itself.
        [fx, fy] = norm(CX + rand(-0.8, 0.8) * GOAL_HALF - p.x, p.team.attackGoalY - p.y);
        v = 300;
      } else {
        [fx, fy] = this.aimAssist(p, p.fx, p.fy);
      }
      if (h.aBuffer > 0) v = 330;
    } else if (p.team.ny(p.y) > 0.7) {
      const err = p.team.tuning.shotError * 40;
      [fx, fy] = norm(CX + rand(-GOAL_HALF, GOAL_HALF) * 0.7 + rand(-err, err) - p.x, p.team.attackGoalY - p.y);
    } else {
      [fx, fy] = norm(rand(-0.5, 0.5), p.team.dir);
    }
    this.kick(p, fx * v, fy * v, 50, h);
    this.emit('header', p.x, p.y, v, { team: p.team, player: p });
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
      this.emit('save', b.x, b.y, sp, { team: p.team, player: p });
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
      this.emit('save', b.x, b.y, sp, { team: p.team, player: p });
    }
  }

  private checkSteals(): void {
    const b = this.ball;
    const o = b.owner;
    if (!o || o.holding) return;
    for (const q of this.other(o.team).players) {
      if (q.state !== 'run' || q.stealCooldown > 0 || q.kickCooldown > 0) continue;
      // A keeper in his own box dives on the ball at an attacker's feet.
      const smother = q.isGK && this.inOwnBox(q.team, b.x, b.y);
      const reach = smother ? 10 : q.human ? 8.5 : 6.5;
      if (dist(q.x, q.y, b.x, b.y) > reach) continue;
      // Just running into a dribbler sometimes wins the ball. In the modern layout
      // people have a tackle button for that, so their bump-steals are rarer.
      const humanBase = this.scheme === 'modern' ? 0.15 : 0.3;
      const base = smother ? 0.35 + q.team.tuning.keeper * 0.4 : q.human ? humanBase : q.team.tuning.steal;
      const chance = base * (q.team.speedMul / o.team.speedMul);
      // The CPU gets fewer goes at a person on the ball.
      q.stealCooldown = !q.human && o.human && !smother ? 0.2 : 0.1;
      if (Math.random() < chance) {
        this.winBall(q, o);
        return;
      }
    }
  }

  /** q takes the ball off o (a tackle, or a keeper smothering it). */
  private winBall(q: Player, o: Player): void {
    const b = this.ball;
    const smother = q.isGK && this.inOwnBox(q.team, b.x, b.y);
    o.stealCooldown = 0.5;
    o.kickCooldown = 0.4;
    if (o.human) {
      o.human.charging = false;
      o.human.action = null;
    }
    b.owner = q;
    b.lastTouch = q;
    b.receiver = null;
    q.aiTimer = smother ? rand(0.8, 1.3) : rand(0.2, 0.4) * q.team.tuning.reaction;
    if (smother) {
      q.holding = true;
      sound.catchBall();
      this.emit('save', b.x, b.y, 0, { team: q.team, player: q });
    } else {
      sound.tackle();
      this.emit('tackle', b.x, b.y, 0, { team: q.team, player: q, other: o });
    }
  }

  /** Announces an attacker reaching the box with the ball. */
  private checkChance(): void {
    const o = this.ball.owner;
    if (!o || o.isGK) {
      if (!o) return;
      this.chanceFor = null;
      return;
    }
    const opp = this.other(o.team);
    if (this.inOwnBox(opp, o.x, o.y)) {
      if (this.chanceFor !== o) {
        this.chanceFor = o;
        this.emit('chance', o.x, o.y, 0, { team: o.team, player: o });
      }
    } else if (this.chanceFor === o) {
      this.chanceFor = null;
    }
  }

  private checkBallOut(): void {
    const b = this.ball;
    if (b.y < 0 && b.py >= 0) this.crossGoalLine(0, -1);
    else if (b.y > PITCH_H && b.py <= PITCH_H) this.crossGoalLine(PITCH_H, 1);
    else if (b.x < 0 || b.x > PITCH_W) this.throwInFor(b.x < 0 ? 0 : PITCH_W);
  }

  /** A throw-in or corner that went straight out without anyone else touching it is taken again. */
  private tryRetake(): boolean {
    const rt = this.retake;
    if (!rt || this.ball.lastTouch !== rt.taker) return false;
    this.ball.owner = null;
    this.startRestart(rt.type, rt.team, rt.x, rt.y, true);
    return true;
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
    if (this.tryRetake()) return;
    const defending = this.teams.find((tm) => tm.goalY === lineY)!;
    const attacking = this.other(defending);
    b.owner = null;
    const last = b.lastTouch;
    if (last && last.team === attacking && Math.hypot(b.vx, b.vy) > 200) {
      this.emit('miss', xAt, lineY, b.z, { team: attacking });
    }
    if (b.lastTouch && b.lastTouch.team === defending) {
      this.startRestart('corner', attacking, xAt < CX ? 2 : PITCH_W - 2, lineY === 0 ? 2 : PITCH_H - 2);
    } else {
      this.startRestart('goalkick', defending, CX + (xAt < CX ? -1 : 1) * SIX_HALF * 0.5, lineY - s * SIX_DEPTH);
    }
  }

  private throwInFor(lineX: number): void {
    if (this.tryRetake()) return;
    const b = this.ball;
    const last = b.lastTouch;
    const team = last ? this.other(last.team) : this.teams[0];
    this.startRestart('throwin', team, lineX, clamp(b.y, 6, PITCH_H - 6));
  }

  private goalScored(t: Team): void {
    t.score++;
    this.scorer = t;
    this.retake = null;
    this.emit('goal', this.ball.x, this.ball.y, Math.hypot(this.ball.vx, this.ball.vy), { team: t, player: this.ball.lastTouch ?? undefined });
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

