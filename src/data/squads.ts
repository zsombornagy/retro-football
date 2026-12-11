import type { TeamData } from './teams';

/**
 * Every club's squad: the same eleven people every match, each with their own
 * look. Listed in formation order: keeper, four defenders (left to right),
 * four midfielders, two forwards. Shirt number is position + 1.
 *
 * All names are made up. They were picked to avoid well-known footballers,
 * so nobody real is being impersonated; change any you like.
 */

/** Skin tones and hair colours, indexed by the squad lists below. */
export const SKINS = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'] as const;
export const HAIRS = ['#2b1d0e', '#4a2f17', '#d9b55a', '#151515', '#8a3b12'] as const;

export interface SquadPlayer {
  name: string;
  skin: string;
  hair: string;
}

/** [surname, skin index, hair index] */
type Row = [string, number, number];

const SQUADS: Record<string, readonly Row[]> = {
  'Rivertown Rovers': [
    ['BRAMWICK', 2, 1], ['TOLLERTON', 3, 0], ['HADLOW', 0, 4], ['ASHGROVE', 0, 2],
    ['PEABRIDGE', 4, 0], ['KINGSLOW', 4, 1], ['DUNWORTH', 0, 0], ['ROOKWELL', 3, 3],
    ['FENNICK', 0, 1], ['OAKSHOTT', 0, 4], ['MARLOWE', 3, 0],
  ],
  'Harbour City': [
    ['SALTWELL', 4, 0], ['MERRIDEW', 1, 4], ['TIDESWELL', 0, 4], ['GULLIVAN', 4, 3],
    ['KEELBY', 0, 1], ['SANDERLING', 0, 4], ['CORRICK', 1, 2], ['HALYARD', 3, 1],
    ['DOCKERILL', 4, 0], ['WAVENEY', 4, 2], ['PORTHAM', 4, 1],
  ],
  'Northgate Athletic': [
    ['GRIMSTEAD', 0, 4], ['FROSTICK', 4, 1], ['THORNABY', 2, 0], ['SKELDON', 4, 0],
    ['ICKERBY', 4, 0], ['BLEASBY', 4, 1], ['NORCOTT', 3, 4], ['COLDHAM', 3, 2],
    ['FELLGATE', 3, 4], ['YARWOOD', 3, 2], ['HOLMVIK', 2, 1],
  ],
  'Old Mill United': [
    ['GRISTLEY', 1, 1], ['BRANWELL', 0, 4], ['HOPKIRK', 2, 4], ['THRESHER', 3, 2],
    ['FARRINGDALE', 3, 2], ['WEIRWOOD', 4, 0], ['STONEACRE', 0, 4], ['CHAFFEY', 3, 1],
    ['BARLEYCORN', 2, 1], ['TWISTLETON', 3, 3], ['OATHAM', 0, 0],
  ],
  'Castle Albion': [
    ['ALBANY', 4, 4], ['MOATFIELD', 2, 2], ['CASTELLO', 2, 4], ['PEVERLEY', 3, 4],
    ['FORTHWICK', 3, 0], ['BASTABLE', 0, 2], ['WARDLEY', 3, 0], ['KEMPSTOW', 0, 2],
    ['BARBICAN', 4, 3], ['TOWERBY', 2, 3], ['GARRISON', 2, 0],
  ],
  'Dynamo Volta': [
    ['VOLTARIC', 3, 2], ['DRAMOVIC', 1, 4], ['KOSTELNY', 0, 3], ['ZAVRATEK', 0, 1],
    ['MIROSLAVSKI', 2, 1], ['BELENKOV', 1, 3], ['TRNKAVA', 3, 3], ['OSMANIC', 0, 1],
    ['PRAVDIN', 3, 3], ['LUKOVSKY', 4, 2], ['STRELNIK', 1, 3],
  ],
  'Sporting Lagoon': [
    ['LAGOEIRO', 4, 2], ['MARESIA', 3, 2], ['VELHINHO', 3, 1], ['CORALES', 1, 0],
    ['ARREBOLA', 1, 1], ['PRAIANO', 1, 1], ['SALGADINHO', 0, 3], ['TORMENTA', 4, 1],
    ['ONDINHO', 2, 2], ['BAHIRO', 0, 1], ['ESPUMADO', 3, 4],
  ],
  'Thunder Valley': [
    ['STORMBY', 2, 4], ['BOLTWOOD', 4, 2], ['RUMBLESBY', 1, 4], ['CLATTERSBY', 4, 0],
    ['GALEFORD', 3, 4], ['HAILEY', 3, 3], ['ECHOLLS', 3, 3], ['VALEMONT', 0, 3],
    ['CRAGWELL', 3, 0], ['GRAYLING', 1, 0], ['DUNCRAIG', 1, 3],
  ],
};

/** A club's eleven, in formation order. */
export function squadOf(team: TeamData): SquadPlayer[] {
  const rows = SQUADS[team.name];
  if (!rows || rows.length !== 11) throw new Error(`No squad of eleven for ${team.name}`);
  return rows.map(([name, s, h]) => ({ name, skin: SKINS[s], hair: HAIRS[h] }));
}
