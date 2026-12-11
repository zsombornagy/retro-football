import { colorDistance, luminance } from '../../engine/canvas';
import type { Kit } from '../../data/teams';

/**
 * The colour of each person's markers (the arrow over their player, their dot
 * on the radar, their hint bar), so it is easy to tell who is who:
 *
 * - The first person on a team gets that team's shirt colour, so the marker
 *   matches the kit (a dark shirt uses its brighter second colour instead).
 * - A teammate sharing the team gets a bright colour that looks like neither
 *   kit nor anyone else's marker, so the two can't be mixed up.
 */
const EXTRA = ['#ffffff', '#ffe45a', '#ff5ad7', '#7dff6a', '#5ad7ff', '#ff9a3a', '#ff5a5a', '#b48cff'];

/** A kit's main colour, made readable as a marker on grass. */
export function teamMarkerColor(kit: Kit): string {
  if (luminance(kit.shirt) >= 0.3) return kit.shirt;
  if (luminance(kit.shirt2) >= 0.3) return kit.shirt2;
  return '#ffffff';
}

/** One colour per person, given each person's side (0 home, 1 away) and the two kits. */
export function personColors(sides: readonly (0 | 1)[], kits: readonly [Kit, Kit]): string[] {
  const used: string[] = [];
  const firstOnSide = new Set<number>();
  const out: string[] = [];
  const avoid = [kits[0].shirt, kits[1].shirt, kits[0].shirt2, kits[1].shirt2];
  sides.forEach((s) => {
    let c: string;
    if (!firstOnSide.has(s)) {
      firstOnSide.add(s);
      c = teamMarkerColor(kits[s]);
    } else {
      // Furthest from both kits and every marker so far.
      let best = EXTRA[0];
      let bestD = -1;
      for (const e of EXTRA) {
        const d = Math.min(...[...avoid, ...used].map((a) => colorDistance(a, e)));
        if (d > bestD) {
          bestD = d;
          best = e;
        }
      }
      c = best;
    }
    used.push(c);
    out.push(c);
  });
  return out;
}
