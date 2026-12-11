import { drawText } from '../../engine/font';
import type { Device } from '../../engine/input';
import type { Scene } from '../../engine/scene';
import { sfx } from '../../game/audio/sfx';
import { music } from '../../game/audio/tunes';
import { VIEW_W } from '../../game/config';
import { personColors } from '../../game/sim/person-colors';
import type { HumanSetup } from '../../game/sim/match';
import { CPU_LEVELS } from '../../game/sim/tuning';
import { TEAMS, awayKit, homeKit } from '../../data/teams';
import type { App } from '../app';
import { HALF_OPTIONS } from '../settings';
import { GREY, YELLOW, drawBackdrop, drawKit, drawStars } from '../ui';
import { ControllersScene } from './controllers';
import { MatchScene } from './match';

const PANEL_X = [80, 240] as const;

/**
 * Each side picks its own team at the same time: people on the home side
 * change the home team, people on the away side the away team. A side with
 * nobody on it is the CPU's, and anyone can change it with up and down.
 * Everyone presses their primary button when they're happy, and the match
 * starts when all are ready.
 */
export class TeamSelectScene implements Scene {
  private ready = new Set<string>();

  constructor(private app: App) {
    music.play('menu');
  }

  /** 0 = home, 1 = away. */
  private teamSide(d: Device): 0 | 1 {
    return this.app.sideOf(d) < 0 ? 0 : 1;
  }

  private onSide(s: 0 | 1): Device[] {
    return this.app.playing().filter((d) => this.teamSide(d) === s);
  }

  private change(s: 0 | 1, delta: number): void {
    const st = this.app.settings;
    const n = TEAMS.length;
    if (s === 0) st.home = (st.home + delta + n) % n;
    else st.away = (st.away + delta + n) % n;
    sfx.blip();
  }

  update(): void {
    const app = this.app;
    const menu = app.input.menu;
    const players = app.playing();
    const primary = app.scheme.primary.button;
    for (const d of players) {
      if (d.pressed[primary]) {
        if (this.ready.has(d.id)) this.ready.delete(d.id);
        else this.ready.add(d.id);
        sfx.select();
      }
      if (this.ready.has(d.id)) continue;
      const delta = (d.nav.right ? 1 : 0) - (d.nav.left ? 1 : 0);
      if (delta) this.change(this.teamSide(d), delta);
    }
    // CPU sides: anyone can flick through them with up and down.
    const cpuSides = ([0, 1] as const).filter((s) => this.onSide(s).length === 0);
    const vertical = (menu.down ? 1 : 0) - (menu.up ? 1 : 0);
    if (vertical && cpuSides.length === 1) this.change(cpuSides[0], vertical);
    if (cpuSides.length === 2) {
      // Nobody playing: a CPU-vs-CPU match. Left/right picks home, up/down picks away.
      const h = (menu.right ? 1 : 0) - (menu.left ? 1 : 0);
      if (h) this.change(0, h);
      if (vertical) this.change(1, vertical);
    }

    if (menu.back) {
      app.save();
      app.go(new ControllersScene(app));
      return;
    }
    const allReady = players.length ? players.every((d) => this.ready.has(d.id)) : menu.confirm;
    if (allReady) {
      app.save();
      const st = app.settings;
      const humans: HumanSetup[] = players.map((device) => ({ device, side: this.teamSide(device) }));
      app.go(new MatchScene(app, { home: TEAMS[st.home], away: TEAMS[st.away], halfSeconds: HALF_OPTIONS[st.halfIdx], level: st.level, humans, scheme: st.controls }));
    }
  }

  render(g: CanvasRenderingContext2D): void {
    const app = this.app;
    const st = app.settings;
    drawBackdrop(g, app);
    drawText(g, 'PICK YOUR TEAMS', VIEW_W / 2, 10, YELLOW, 2, 'center');

    const players = app.playing();
    const hk = homeKit(TEAMS[st.home]);
    const kits = [hk, awayKit(TEAMS[st.away], hk)];
    const blink = Math.floor(app.t * 3) % 2 === 0;
    // The colours people's markers will have in the match.
    const colors = personColors(players.map((d) => this.teamSide(d)), [kits[0], kits[1]]);
    ([0, 1] as const).forEach((s) => {
      const x = PANEL_X[s];
      const team = TEAMS[s === 0 ? st.home : st.away];
      const devs = this.onSide(s);
      const cpu = devs.length === 0;
      g.fillStyle = 'rgba(16,20,31,0.6)';
      g.fillRect(x - 70, 32, 140, 132);
      drawText(g, s === 0 ? 'HOME' : 'AWAY', x, 37, GREY, 1, 'center');
      drawKit(g, kits[s], x, 88, 3, Math.floor(app.t * 6 + s * 2) % 4);
      const locked = !cpu && devs.every((d) => this.ready.has(d.id));
      if (!locked && blink) {
        drawText(g, cpu ? '^' : '<', x - 34, 66, YELLOW, 2, 'center');
        drawText(g, cpu ? 'V' : '>', x + 34, 66, YELLOW, 2, 'center');
      }
      drawText(g, team.name, x, 98, '#ffffff', 1, 'center');
      drawStars(g, team.rating, x - 12, 107);

      if (cpu) {
        drawText(g, 'CPU TEAM', x, 120, GREY, 1, 'center');
        drawText(g, `LEVEL: ${CPU_LEVELS[st.level].name}`, x, 130, GREY, 1, 'center');
        drawText(g, players.length || s === 1 ? 'UP/DOWN: CHANGE' : 'LEFT/RIGHT: CHANGE', x, 150, '#ffffff', 1, 'center');
        return;
      }
      devs.forEach((d, i) => {
        const idx = players.indexOf(d);
        const y = 118 + i * 11;
        const ok = this.ready.has(d.id);
        drawText(g, `P${idx + 1}`, x - 50, y, colors[idx] ?? '#ffffff');
        drawText(g, ok ? 'READY!' : `${app.input.label(d, app.scheme.primary.button)}: READY`, x + 50, y, ok ? '#7dff6a' : '#ffffff', 1, 'right');
      });
    });

    drawText(g, `MATCH: ${HALF_OPTIONS[st.halfIdx] / 60} MIN HALVES   (CHANGE IN OPTIONS)`, VIEW_W / 2, 176, GREY, 1, 'center');
    if (players.length) {
      drawText(g, 'LEFT/RIGHT: CHANGE YOUR TEAM, THEN PRESS READY', VIEW_W / 2, 198, '#ffffff', 1, 'center');
      drawText(g, 'THE MATCH STARTS WHEN EVERYONE IS READY', VIEW_W / 2, 208, GREY, 1, 'center');
    } else {
      drawText(g, 'NOBODY PLAYING: WATCH CPU V CPU.  SPACE: START', VIEW_W / 2, 198, '#ffffff', 1, 'center');
    }
    drawText(g, 'ESC / B: BACK', VIEW_W / 2, 220, GREY, 1, 'center');
  }
}
