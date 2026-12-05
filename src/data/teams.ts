/** Fictional clubs. Rating (1-5) nudges player speed and tackling. */

export type KitPattern = 'plain' | 'stripes' | 'hoops' | 'halves' | 'sash';

export interface Kit {
  shirt: string;
  shirt2: string;
  pattern: KitPattern;
  shorts: string;
  socks: string;
  gk: string;
}

export interface TeamData extends Kit {
  name: string;
  short: string;
  rating: number;
}

export const TEAMS: readonly TeamData[] = [
  { name: 'Rivertown Rovers', short: 'RIV', shirt: '#d83a3a', shirt2: '#ffffff', pattern: 'plain', shorts: '#ffffff', socks: '#d83a3a', gk: '#3ad85a', rating: 4 },
  { name: 'Harbour City', short: 'HAR', shirt: '#6ec6ff', shirt2: '#ffffff', pattern: 'plain', shorts: '#1c2a5a', socks: '#6ec6ff', gk: '#ffb000', rating: 4 },
  { name: 'Northgate Athletic', short: 'NGA', shirt: '#ffd23a', shirt2: '#1a1a1a', pattern: 'stripes', shorts: '#1a1a1a', socks: '#ffd23a', gk: '#8a5aff', rating: 3 },
  { name: 'Old Mill United', short: 'OMU', shirt: '#2e9e4a', shirt2: '#ffffff', pattern: 'hoops', shorts: '#ffffff', socks: '#2e9e4a', gk: '#ff6ac1', rating: 3 },
  { name: 'Castle Albion', short: 'CAS', shirt: '#f4f4f4', shirt2: '#1c2a7a', pattern: 'sash', shorts: '#1c2a7a', socks: '#f4f4f4', gk: '#ff7a1a', rating: 5 },
  { name: 'Dynamo Volta', short: 'DYN', shirt: '#7a3ad8', shirt2: '#ffd23a', pattern: 'halves', shorts: '#ffffff', socks: '#7a3ad8', gk: '#3ad8c8', rating: 3 },
  { name: 'Sporting Lagoon', short: 'SPL', shirt: '#ff8a1a', shirt2: '#1a1a1a', pattern: 'plain', shorts: '#1a1a1a', socks: '#ff8a1a', gk: '#4a8aff', rating: 2 },
  { name: 'Thunder Valley', short: 'THV', shirt: '#2a2a3a', shirt2: '#e8e83a', pattern: 'stripes', shorts: '#2a2a3a', socks: '#e8e83a', gk: '#e83a3a', rating: 2 },
];

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function colorDist(a: string, b: string): number {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function homeKit(t: TeamData): Kit {
  return { shirt: t.shirt, shirt2: t.shirt2, pattern: t.pattern, shorts: t.shorts, socks: t.socks, gk: t.gk };
}

/** The away side switches to a change kit when its shirts would clash with the home side. */
export function awayKit(t: TeamData, against: Kit): Kit {
  const k = homeKit(t);
  if (colorDist(k.shirt, against.shirt) > 150) return k;
  const dark = luminance(against.shirt) > 0.5;
  const base = dark ? '#22222e' : '#f2f2f2';
  return {
    shirt: base,
    shirt2: t.shirt,
    pattern: 'sash',
    shorts: base,
    socks: t.shirt,
    gk: colorDist(k.gk, against.gk) > 100 ? k.gk : '#9a9a9a',
  };
}
