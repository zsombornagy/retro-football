// Generates the README's charts from headless simulations of the real game code.
//
//   npm run docs:charts
//
// Loads the TypeScript sources through Vite (no build step), plays CPU matches
// with fixed seeds, and writes small self-contained SVGs to docs/. The SVGs
// follow the viewer's light or dark mode.
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const load = (p) => server.ssrLoadModule(p);
const { Match } = await load('/src/game/sim/match.ts');
const { Ball } = await load('/src/game/sim/ball.ts');
const { TEAMS } = await load('/src/data/teams.ts');
const { CPU_LEVELS } = await load('/src/game/sim/tuning.ts');
const C = await load('/src/game/config.ts');

const MATCHES = 24;
const HALF = 120; // the default 2-minute halves

// ------------------------------------------------------------------ data

const levels = CPU_LEVELS.map((lv, level) => {
  const totals = { goals: 0, shots: 0, saves: 0, onTarget: 0, passes: 0, passAcc: 0, fouls: 0, cards: 0, pens: 0, ms: 0 };
  const shots = [];
  for (let k = 0; k < MATCHES; k++) {
    const m = new Match({ home: TEAMS[k % 8], away: TEAMS[(k + 3) % 8], halfSeconds: HALF, level, humans: [], seed: 1000 * level + k });
    const open = []; // shots in flight, to mark the ones that went in
    m.on((e) => {
      if (e.type === 'shot') {
        totals.shots++;
        const t = e.player.team;
        // Normalise: everyone attacks the goal at the bottom (y = PITCH_H).
        const x = t.attackDir > 0 ? e.x : C.PITCH_W - e.x;
        const y = t.attackDir > 0 ? e.y : C.PITCH_H - e.y;
        const s = { x, y, goal: false, team: t };
        shots.push(s);
        open.push(s);
      } else if (e.type === 'goal') {
        totals.goals++;
        const s = open.filter((o) => o.team === e.team).pop();
        if (s) s.goal = true;
        open.length = 0;
      } else if (e.type === 'foul') {
        if (e.penalty) totals.pens++;
      } else if (e.type === 'save' && e.speed > 180) {
        totals.saves++;
      } else if (e.type === 'possess' || e.type === 'restart') {
        open.length = 0;
      }
    });
    const t0 = performance.now();
    while (m.phase !== 'over') m.step(C.STEP);
    totals.ms += performance.now() - t0;
    for (const s of m.stats.teams) {
      totals.onTarget += s.onTarget;
      totals.passes += s.passes;
      totals.passAcc += s.passes ? s.passesCompleted / s.passes / 2 : 0.5;
      totals.fouls += s.fouls;
      totals.cards += s.yellow + s.red;
    }
  }
  const per = (v) => v / MATCHES;
  return {
    name: lv.name, goals: per(totals.goals), shots: per(totals.shots), saves: per(totals.saves), shotList: shots,
    onTarget: per(totals.onTarget), passes: per(totals.passes), passAcc: per(totals.passAcc), fouls: per(totals.fouls),
    cards: per(totals.cards), pens: per(totals.pens), ms: per(totals.ms),
  };
});

/** Flight of a lob over distance d, using the same launch maths as kicks.ts lobTo(). */
function lobPath(d) {
  const vz = Math.min(270, Math.max(140, 100 + d * 0.4));
  const T = (2 * vz) / C.GRAVITY;
  const v = ((d * C.AIR_K) / (1 - Math.exp(-C.AIR_K * T))) * 0.9;
  const b = new Ball();
  b.x = 0;
  b.y = 0;
  b.vx = v;
  b.vz = vz;
  b.z = 1;
  const pts = [[0, 0]];
  let bounces = 0;
  for (let i = 0; i < 600 && bounces < 3; i++) {
    if (b.integrate(C.STEP) > 0) bounces++;
    pts.push([b.x, b.z]);
    if (b.z === 0 && b.vz === 0) break;
  }
  return pts;
}
const lobs = [100, 200, 300].map((d) => ({ d, pts: lobPath(d) }));

await server.close();

// ------------------------------------------------------------------ svg helpers

const STYLE = `
  <style>
    .surface { fill: #ffffff; }
    .text { fill: #191919; font: 12px system-ui, -apple-system, Segoe UI, sans-serif; }
    .muted { fill: #666666; font: 11px system-ui, -apple-system, Segoe UI, sans-serif; }
    .title { fill: #191919; font: 600 14px system-ui, -apple-system, Segoe UI, sans-serif; }
    .grid { stroke: #e6e6e6; stroke-width: 1; }
    .axis { stroke: #b3b3b3; stroke-width: 1; }
    .s1 { fill: #257de0; stroke: #257de0; } .s2 { fill: #f47230; stroke: #f47230; } .s3 { fill: #00b894; stroke: #00b894; }
    .l1, .l2, .l3 { fill: none; stroke-width: 2; stroke-linejoin: round; }
    .l1 { stroke: #257de0; } .l2 { stroke: #f47230; } .l3 { stroke: #00b894; }
    .ring { stroke: #ffffff; stroke-width: 2; }
    .pitch { fill: #f3f6f1; stroke: #b9c4b3; stroke-width: 1; }
    .mark { fill: none; stroke: #b9c4b3; stroke-width: 1; }
    @media (prefers-color-scheme: dark) {
      .surface { fill: #191919; }
      .text, .title { fill: #efefef; }
      .muted { fill: #9c9c9c; }
      .grid { stroke: #303030; } .axis { stroke: #555555; }
      .s1 { fill: #338ced; stroke: #338ced; } .s2 { fill: #e76624; stroke: #e76624; } .s3 { fill: #00a888; stroke: #00a888; }
      .l1 { stroke: #338ced; } .l2 { stroke: #e76624; } .l3 { stroke: #00a888; }
      .ring { stroke: #191919; }
      .pitch { fill: #1f241d; stroke: #3c4637; } .mark { stroke: #3c4637; }
    }
  </style>`;

const svg = (w, h, body, label) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${label}">${STYLE}
  <rect class="surface" width="${w}" height="${h}" rx="8"/>${body}
</svg>
`;
const f1 = (v) => v.toFixed(1);
/** A bar with a 4px rounded top and a square base. */
const bar = (x, y, w, h, cls) =>
  h < 4 ? `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}"/>` : `<path class="${cls}" d="M${x},${y + h}V${y + 4}q0,-4 4,-4h${w - 8}q4,0 4,4V${y + h}Z"/>`;
const legend = (x, y, items) =>
  items.map(([label, cls], i) => `<rect class="${cls}" x="${x + i * 92}" y="${y - 9}" width="10" height="10" rx="2"/><text class="text" x="${x + i * 92 + 15}" y="${y}">${label}</text>`).join('');

// ------------------------------------------------------------------ chart 1: per level

{
  const W = 400;
  const H = 280;
  const pad = { l: 36, r: 12, t: 58, b: 36 };
  const series = [['Shots', 'shots', 's1'], ['Saves', 'saves', 's2'], ['Goals', 'goals', 's3']];
  const max = Math.ceil(Math.max(...levels.flatMap((l) => [l.shots, l.saves, l.goals])) / 5) * 5;
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const groupW = (W - pad.l - pad.r) / levels.length;
  const bw = 22;
  let body = `<text class="title" x="16" y="24">Shots, saves and goals per match</text>`;
  body += legend(16, 46, series.map(([n, , c]) => [n, c]));
  for (let v = 0; v <= max; v += 5) body += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text class="muted" x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  levels.forEach((l, i) => {
    const gx = pad.l + i * groupW + groupW / 2 - (bw * 3 + 4) / 2;
    series.forEach(([, key, cls], j) => {
      const x = gx + j * (bw + 2);
      body += `<g><title>${l.name}: ${f1(l[key])} ${key} per match</title>${bar(x, y(l[key]), bw, y(0) - y(l[key]), cls)}</g>`;
      body += `<text class="muted" x="${x + bw / 2}" y="${y(l[key]) - 4}" text-anchor="middle">${f1(l[key])}</text>`;
    });
    body += `<text class="text" x="${pad.l + i * groupW + groupW / 2}" y="${H - pad.b + 16}" text-anchor="middle">${l.name}</text>`;
  });
  body += `<line class="axis" x1="${pad.l}" x2="${W - pad.r}" y1="${y(0)}" y2="${y(0)}"/>`;
  body += `<text class="muted" x="16" y="${H - 6}">CPU v CPU · ${MATCHES} matches per level · 2-minute halves</text>`;
  writeFileSync('docs/chart-levels.svg', svg(W, H, body, 'Bar chart of shots, saves and goals per match at each CPU level'));
}

// ------------------------------------------------------------------ chart 2: lob flight

{
  const W = 400;
  const H = 240;
  const pad = { l: 36, r: 16, t: 50, b: 40 };
  const maxX = 360;
  const maxZ = 100;
  const x = (v) => pad.l + (W - pad.l - pad.r) * (v / maxX);
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / maxZ);
  let body = `<text class="title" x="16" y="24">Height of a lobbed ball over distance</text>`;
  body += `<text class="muted" x="16" y="40">Lobs aimed 100, 200 and 300 px, labelled where they land</text>`;
  for (let v = 0; v <= maxZ; v += 25) body += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text class="muted" x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  for (let v = 0; v <= maxX; v += 100) body += `<text class="muted" x="${x(v)}" y="${H - pad.b + 16}" text-anchor="middle">${v}</text>`;
  body += `<line class="axis" x1="${pad.l}" x2="${W - pad.r}" y1="${y(0)}" y2="${y(0)}"/>`;
  body += `<line class="grid" stroke-dasharray="3 3" x1="${pad.l}" x2="${W - pad.r}" y1="${y(C.CROSSBAR)}" y2="${y(C.CROSSBAR)}"/><text class="muted" x="${W - pad.r}" y="${y(C.CROSSBAR) - 4}" text-anchor="end">crossbar</text>`;
  const cls = ['l1', 'l2', 'l3'];
  lobs.forEach((l, i) => {
    const pts = l.pts.filter(([px]) => px <= maxX);
    body += `<polyline class="${cls[i]}" points="${pts.map(([px, pz]) => `${x(px).toFixed(1)},${y(pz).toFixed(1)}`).join(' ')}"/>`;
    // Label each lob where it first lands.
    const land = pts.find(([, pz], k) => k > 2 && pz <= 0.01) ?? pts[pts.length - 1];
    body += `<line class="${cls[i]}" x1="${x(land[0])}" x2="${x(land[0])}" y1="${y(0)}" y2="${y(0) + 5}"/>`;
    body += `<text class="text" x="${x(land[0])}" y="${y(0) - 5}" text-anchor="middle">${l.d}</text>`;
  });
  body += `<text class="muted" x="${(W + pad.l) / 2}" y="${H - 8}" text-anchor="middle">Distance and height in world px</text>`;
  writeFileSync('docs/chart-lob.svg', svg(W, H, body, 'Line chart of ball height against distance for three lobs'));
}

// ------------------------------------------------------------------ chart 3: shot map

{
  const all = levels.flatMap((l) => l.shotList);
  const W = 400;
  const H = 280;
  const s = 360 / C.PITCH_W; // attacking half: the bottom 280 world px shown
  const view = 300; // world px from the goal line shown
  const ox = 20;
  const oy = 52;
  const px = (v) => ox + v * s;
  const py = (v) => oy + (v - (C.PITCH_H - view)) * s;
  const goals = all.filter((p) => p.goal).length;
  let body = `<text class="title" x="16" y="24">Where CPU shots are taken from</text>`;
  body += legend(16, 44, [[`Shot (${all.length - goals})`, 's1'], [`Goal (${goals})`, 's2']]);
  // The attacking end, goal at the bottom.
  const bottom = py(C.PITCH_H);
  body += `<rect class="pitch" x="${px(0)}" y="${py(C.PITCH_H - view)}" width="${C.PITCH_W * s}" height="${bottom - py(C.PITCH_H - view)}"/>`;
  body += `<rect class="mark" x="${px(C.CX - C.BOX_HALF)}" y="${py(C.PITCH_H - C.BOX_DEPTH)}" width="${C.BOX_HALF * 2 * s}" height="${bottom - py(C.PITCH_H - C.BOX_DEPTH)}"/>`;
  body += `<rect class="mark" x="${px(C.CX - C.SIX_HALF)}" y="${py(C.PITCH_H - C.SIX_DEPTH)}" width="${C.SIX_HALF * 2 * s}" height="${bottom - py(C.PITCH_H - C.SIX_DEPTH)}"/>`;
  body += `<rect class="axis" x="${px(C.CX - C.GOAL_HALF)}" y="${bottom}" width="${C.GOAL_HALF * 2 * s}" height="4" fill="none"/>`;
  const inView = all.filter((p) => p.y > C.PITCH_H - view);
  for (const p of inView.filter((q) => !q.goal)) body += `<circle class="s1 ring" cx="${px(p.x).toFixed(1)}" cy="${py(p.y).toFixed(1)}" r="3" fill-opacity="0.75"/>`;
  for (const p of inView.filter((q) => q.goal)) body += `<circle class="s2 ring" cx="${px(p.x).toFixed(1)}" cy="${py(p.y).toFixed(1)}" r="4"/>`;
  body += `<text class="muted" x="16" y="${H - 8}">${MATCHES * 3} CPU matches, all turned to attack the bottom goal</text>`;
  writeFileSync('docs/chart-shots.svg', svg(W, H, body, 'Shot map of the attacking half, with goals highlighted'));
}

// ------------------------------------------------------------------ README table

{
  const rows = [
    ['Goals', (l) => f1(l.goals)],
    ['Shots', (l) => f1(l.shots)],
    ['Saves', (l) => f1(l.saves)],
    ['Passes (completed)', (l) => `${Math.round(l.passes)} (${Math.round(l.passAcc * 100)}%)`],
    ['Fouls', (l) => f1(l.fouls)],
    ['Cards', (l) => f1(l.cards)],
    ['Penalties', (l) => f1(l.pens)],
  ];
  const ms = levels.reduce((a, l) => a + l.ms, 0) / levels.length;
  const table = [
    `| Per match (${MATCHES} seeded matches per level) | ${levels.map((l) => l.name).join(' | ')} |`,
    `| --- | ${levels.map(() => '---:').join(' | ')} |`,
    ...rows.map(([name, fn]) => `| ${name} | ${levels.map(fn).join(' | ')} |`),
    '',
    `A full ${(HALF * 2) / 60}-minute match (${(HALF * 2 * 60).toLocaleString('en')} simulation steps) runs headlessly in about ${Math.round(ms)} ms, roughly ${(Math.round((HALF * 2 * 1000) / ms / 100) * 100).toLocaleString('en')} times faster than real time.`,
  ].join('\n');
  const readme = readFileSync('README.md', 'utf8');
  const re = /(<!-- balance:start -->)[\s\S]*?(<!-- balance:end -->)/;
  if (re.test(readme)) writeFileSync('README.md', readme.replace(re, `$1\n${table}\n$2`));
  console.log(table);
}

console.log(levels.map((l) => `${l.name}: ${f1(l.goals)} goals, ${f1(l.shots)} shots, ${f1(l.saves)} saves per match`).join('\n'));
