import { drawText } from '../engine/font';
import { VIEW_W } from '../game/config';
import type { Match } from '../game/sim/match';
import type { GoalRecord } from '../game/sim/stats';
import { GREY, WHITE } from './ui';

/** Row height of the stats table. */
export const STATS_ROW = 11;

/**
 * The match stats as a two-sided table: home on the left, away on the right,
 * with a bar under each row split in the two teams' colours.
 */
export function drawStatsPanel(g: CanvasRenderingContext2D, m: Match, y: number, width = 220): number {
  const s = m.stats;
  const [home, away] = m.teams;
  const rows: Array<[string, number, number, string, string]> = [];
  const row = (label: string, a: number, b: number, fmt = (v: number) => String(v)) => rows.push([label, a, b, fmt(a), fmt(b)]);
  const pct = (v: number) => `${v}%`;
  row('POSSESSION', s.possessionPct(0), s.possessionPct(1), pct);
  row('SHOTS', s.teams[0].shots, s.teams[1].shots);
  row('ON TARGET', s.teams[0].onTarget, s.teams[1].onTarget);
  row('PASSES', s.teams[0].passes, s.teams[1].passes);
  row('PASS ACCURACY', s.passAccuracy(0), s.passAccuracy(1), pct);
  row('TACKLES WON', s.teams[0].tackles, s.teams[1].tackles);
  row('CORNERS', s.teams[0].corners, s.teams[1].corners);
  row('FOULS', s.teams[0].fouls, s.teams[1].fouls);
  const [h, a] = s.teams;
  rows.push(['CARDS (YELLOW/RED)', h.yellow + h.red * 2, a.yellow + a.red * 2, `${h.yellow}/${h.red}`, `${a.yellow}/${a.red}`]);

  const x0 = Math.round(VIEW_W / 2 - width / 2);
  const x1 = x0 + width;
  g.fillStyle = 'rgba(16,20,31,0.82)';
  g.fillRect(x0 - 6, y - 4, width + 12, rows.length * STATS_ROW + 6);
  rows.forEach(([label, a, b, ta, tb], i) => {
    const ry = y + i * STATS_ROW;
    drawText(g, ta, x0, ry, WHITE, 1, 'left', null);
    drawText(g, tb, x1, ry, WHITE, 1, 'right', null);
    drawText(g, label, VIEW_W / 2, ry, GREY, 1, 'center', null);
    // Each team's share, as a bar from the middle outwards.
    const total = a + b;
    const half = width / 2;
    const wa = total ? Math.round((a / total) * half) : 0;
    const wb = total ? Math.round((b / total) * half) : 0;
    g.fillStyle = '#2a3048';
    g.fillRect(x0, ry + 7, width, 1);
    g.fillStyle = home.kit.shirt;
    g.fillRect(VIEW_W / 2 - wa, ry + 7, wa, 1);
    g.fillStyle = away.kit.shirt;
    g.fillRect(VIEW_W / 2, ry + 7, wb, 1);
  });
  return y + rows.length * STATS_ROW;
}

/** A team's scorers, one per line: "BRAMWICK 23'", "OAKSHOTT 51' (OG)". At most `max` lines. */
export function drawScorers(g: CanvasRenderingContext2D, goals: GoalRecord[], side: 0 | 1, x: number, y: number, max = 3): void {
  const mine = goals.filter((gl) => gl.side === side);
  const lines = mine.slice(0, max).map((gl) => `${gl.scorer} ${gl.minute}${gl.own ? ' (OG)' : ''}`);
  if (mine.length > max) lines[max - 1] = `+${mine.length - max + 1} MORE`;
  lines.forEach((l, i) => drawText(g, l, x, y + i * 8, GREY, 1, 'center', null));
}
