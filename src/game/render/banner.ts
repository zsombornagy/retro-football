import { drawText, drawTextOutlined, textWidth } from '../../engine/font';
import { VIEW_W } from '../config';
import type { MatchEvent, RestartType } from '../sim/events';
import type { Match } from '../sim/match';

const LABELS: Record<RestartType, string> = { throwin: 'THROW-IN', corner: 'CORNER', goalkick: 'GOAL KICK', kickoff: 'KICK OFF', freekick: 'FREE KICK', penalty: 'PENALTY!' };

/** The announcements across the top of the screen: "CORNER", "HALF TIME", a bouncing "GOAL!". */
export class Banner {
  text = '';
  /** Time left on screen, and how long it was shown for. */
  t = 0;
  private length = 0;
  private big = false;
  private sponsor = false;
  /** Time left before a free-kick or penalty banner may replace the foul's one. */
  private keep = 0;

  get showing(): boolean {
    return this.t > 0 && !!this.text;
  }

  private show(text: string, t: number, opts: { big?: boolean; sponsor?: boolean } = {}): void {
    this.text = text;
    this.t = this.length = t;
    this.big = !!opts.big;
    this.sponsor = !!opts.sponsor;
  }

  onEvent(m: Match, e: MatchEvent): void {
    switch (e.type) {
      case 'kickoff':
        if (e.reason === 'start') this.show(m.cfg.practice ? 'PRACTICE: TRY OUT THE CONTROLS' : `${m.teams[0].data.name} V ${m.teams[1].data.name}`, 2.5);
        else if (e.reason === 'second-half') this.show('SECOND HALF', 1.5);
        break;
      case 'foul': {
        const who = e.player.name;
        const what = e.second ? `SECOND YELLOW: ${who}. OFF!` : e.card === 'red' ? `RED CARD: ${who}` : e.card === 'yellow' ? `YELLOW CARD: ${who}` : 'FOUL!';
        this.show(e.penalty ? `${what}  PENALTY!` : what, e.card ? 2.6 : 1.4);
        this.keep = this.t;
        break;
      }
      case 'restart':
        // The foul's banner already says what happened.
        if (this.keep > 0 && (e.restart === 'freekick' || e.restart === 'penalty')) break;
        this.show(LABELS[e.restart], 1.4);
        break;
      case 'retake':
        this.show(`${LABELS[e.restart]}: TAKE IT AGAIN`, 2);
        break;
      case 'addedtime':
        this.show(`+${e.minutes} ${e.minutes === 1 ? 'MINUTE' : 'MINUTES'} ADDED TIME`, 2.5);
        break;
      case 'halftime':
        this.show('HALF TIME', 3.5, { sponsor: true });
        break;
      case 'fulltime':
        this.show('FULL TIME', 3.5, { sponsor: true });
        break;
      case 'goal':
        this.show('GOAL!', 3, { big: true });
        break;
      default:
        break;
    }
  }

  update(dt: number): void {
    this.t -= dt;
    this.keep -= dt;
  }

  draw(g: CanvasRenderingContext2D, m: Match, time: number): void {
    if (!this.showing) return;
    if (this.big) {
      // Drops in from above with a bounce, then flashes.
      const age = this.length - this.t;
      const drop = age < 0.45 ? Math.round(-80 * Math.pow(1 - age / 0.45, 2) * Math.abs(Math.cos(age * 9))) : 0;
      const flash = Math.floor(time * 8) % 2 ? '#ffe45a' : '#ffffff';
      drawTextOutlined(g, this.text, VIEW_W / 2, 62 + drop, flash, '#10161e', 6, 'center', '#c0392b');
      if (m.scorer && age > 0.4) drawTextOutlined(g, m.scorer.data.name, VIEW_W / 2, 104, '#ffffff', '#10161e', 1, 'center');
      return;
    }
    const w = textWidth(this.text) + 24;
    const x = Math.round(VIEW_W / 2 - w / 2);
    g.fillStyle = 'rgba(16,20,31,0.85)';
    g.fillRect(x, 26, w, 15);
    g.fillStyle = '#ffe45a';
    g.fillRect(x, 26, w, 1);
    g.fillRect(x, 40, w, 1);
    drawText(g, this.text, VIEW_W / 2, 31, '#ffffff', 1, 'center');
    if (this.sponsor) {
      const s = m.sponsor;
      const line = `BROUGHT TO YOU BY ${s.name}`;
      const sw = textWidth(line) + 12;
      g.fillStyle = s.bg;
      g.fillRect(Math.round(VIEW_W / 2 - sw / 2), 44, sw, 11);
      drawText(g, line, VIEW_W / 2, 47, s.fg, 1, 'center', null);
    }
  }
}
