import type { Device } from '../../engine/input';
import { Rng } from '../../engine/rng';
import { awayKit, homeKit, type TeamData } from '../../data/teams';
import { squadNames } from '../../data/names';
import { SPONSORS, type Sponsor } from '../../data/sponsors';
import { HUMAN_COLORS } from '../config';
import { assignChasers } from '../ai/positioning';
import { SCHEMES, type ControlScheme, type SchemeId } from '../control/schemes';
import { updateHumans } from '../control/human-control';
import { autoSwitch } from '../control/switching';
import { updateBall } from './ball-physics';
import { Ball } from './ball';
import type { MatchEvent, MatchListener, RestartType } from './events';
import { setupKickoff, updateFlow } from './flow';
import { Human } from './human';
import { updatePlayers } from './movement';
import { Player, Team } from './player';
import { checkBallOut, checkChance } from './referee';
import { updateRestart, updateRetake } from './restarts';
import { checkPossession, checkSteals } from './touches';
import { CPU_LEVELS, FORMATION, HAIRS, SKINS, TEAMMATES } from './tuning';

/**
 * restart: the ball is dead, waiting for a kick-off or set piece to be taken.
 * play:    open play.
 * goal:    celebrating a goal; a kick-off follows.
 * break:   half time or full time whistle; the second half or the end follows.
 * over:    the match has finished.
 */
export type Phase = 'restart' | 'play' | 'goal' | 'break' | 'over';

/** A kick-off or set piece waiting to be taken. */
export interface Restart {
  type: RestartType;
  team: Team;
  /** Where the ball is placed. */
  x: number;
  y: number;
  /** Direction the taker faces: into the pitch. */
  fx: number;
  fy: number;
  taker: Player;
  /** The taker is on the spot with the ball. */
  ready: boolean;
  /** Time since the whistle, and since the taker was ready. */
  t: number;
  readyT: number;
  /** How long a CPU taker waits before taking it. */
  aiDelay: number;
  /** A teammate asked to come short for a quick pass. */
  called: Player | null;
}

/** A set piece just taken: if it goes straight out untouched, it is taken again. */
export interface Retake {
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
  /** Real seconds per half. */
  halfSeconds: number;
  /** CPU difficulty, an index into CPU_LEVELS. */
  level: number;
  humans: HumanSetup[];
  /** Button layout. Defaults to modern. */
  scheme?: SchemeId;
  /** Random seed. The same seed and inputs replay the same match. */
  seed?: number;
}

/**
 * A football match: all of its state, and the fixed-step update that moves it on.
 *
 * The simulation is split into systems, each a module of plain functions that
 * take the match: movement, ball physics, touches (control, tackles, saves),
 * kicks, the referee (lines and goals), restarts and the match flow. People
 * steer through control schemes (control/), the CPU through the AI (ai/).
 *
 * Nothing in here draws or plays sound. What happens is reported as events,
 * which are delivered to listeners at the end of each step.
 */
export class Match {
  readonly rng: Rng;
  readonly teams: [Team, Team];
  readonly ball = new Ball();
  readonly humans: Human[] = [];
  readonly players: Player[] = [];
  readonly scheme: ControlScheme;
  /** Today's (made-up) match sponsor. */
  readonly sponsor: Sponsor;

  phase: Phase = 'restart';
  /** Time left in the goal celebration or break. */
  phaseT = 0;
  restart: Restart | null = null;
  retake: Retake | null = null;
  half = 1;
  /** Seconds played in this half. */
  clock = 0;
  /** The team that scored most recently. */
  scorer: Team | null = null;
  /** Who was on the ball when a "chance" was last announced. */
  chanceFor: Player | null = null;
  /** Kicked off the first half; the other team kicks off the second. */
  kickoffFirst: Team;
  /** Each team's player currently sent to chase the ball (see ai/positioning.ts). */
  readonly chasers = new Map<Team, Player | null>();

  private listeners: MatchListener[] = [];
  private pending: MatchEvent[] = [];

  constructor(readonly cfg: MatchConfig) {
    this.rng = new Rng(cfg.seed);
    this.scheme = SCHEMES[cfg.scheme ?? 'modern'];
    this.sponsor = this.rng.pick(SPONSORS);
    const hk = homeKit(cfg.home);
    const ak = awayKit(cfg.away, hk);
    const hasHumans = (s: number) => cfg.humans.some((h) => h.side === s);
    // Teams with people on them get helpful AI teammates; CPU teams use the chosen level.
    const cpu = (s: number) => (hasHumans(s) ? TEAMMATES : (CPU_LEVELS[cfg.level] ?? CPU_LEVELS[1]));
    this.teams = [new Team(0, cfg.home, hk, 1, cpu(0)), new Team(1, cfg.away, ak, -1, cpu(1))];
    for (const t of this.teams) {
      const names = squadNames(t.data.name);
      FORMATION.forEach((f, i) => {
        const p = new Player(t, i, f.role, { lat: f.lat, depth: f.depth }, { skin: this.rng.pick(SKINS), hair: this.rng.pick(HAIRS) });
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
    this.kickoffFirst = this.teams[this.rng.int(2)];
    setupKickoff(this, this.kickoffFirst, 'start');
  }

  // ---------------------------------------------------------------- events

  /** Listen to everything that happens. Returns a function that stops listening. */
  on(listener: MatchListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  /** Reports an event. Listeners hear it at the end of the step, once the state is consistent. */
  emit(e: MatchEvent): void {
    this.pending.push(e);
  }

  private flush(): void {
    if (!this.pending.length) return;
    const events = this.pending;
    this.pending = [];
    for (const e of events) for (const l of this.listeners) l(e);
  }

  // ---------------------------------------------------------------- the step

  step(dt: number): void {
    if (this.phase === 'over') return;
    const b = this.ball;
    b.px = b.x;
    b.py = b.y;
    updateHumans(this, dt);
    if (this.phase === 'play' || (this.phase === 'restart' && this.restart?.type !== 'kickoff')) this.clock += dt;
    updateRetake(this, dt);
    assignChasers(this);
    if (this.phase === 'restart') updateRestart(this, dt);
    updatePlayers(this, dt);
    updateBall(this, dt);
    if (this.phase === 'play') {
      checkPossession(this);
      checkSteals(this);
      checkBallOut(this);
      checkChance(this);
    }
    autoSwitch(this);
    updateFlow(this, dt);
    this.flush();
  }

  // ---------------------------------------------------------------- queries

  other(t: Team): Team {
    return t === this.teams[0] ? this.teams[1] : this.teams[0];
  }

  /** Match minute for the clock display (0-90). */
  minute(): number {
    const m = Math.floor((this.clock / this.cfg.halfSeconds) * 45);
    return Math.min(45, m) + (this.half - 1) * 45;
  }

  /** The player a team sends after the ball, if any. */
  chaserOf(t: Team): Player | null {
    return this.chasers.get(t) ?? null;
  }

  get inPlay(): boolean {
    return this.phase === 'play';
  }
}
