import { Rng, hashString } from '../engine/rng';

/**
 * Made-up footballer surnames. Each team gets eleven of them, shuffled with a
 * seed from the team's name so a club keeps the same players every match.
 */
const SURNAMES = [
  'BAKER', 'OKAFOR', 'NOVAK', 'FISCHER', 'MOREAU', 'TANAKA', 'LARSEN', 'PETROV', 'ROSSI', 'MURPHY',
  'HUGHES', 'COSTA', 'MENDES', 'VARGA', 'HOLM', 'KOWALSKI', 'DUBOIS', 'BRENNAN', 'SATO', 'NIELSEN',
  'OYELARAN', 'PARK', 'QUINN', 'REYES', 'SANTOS', 'TURNER', 'URBAN', 'VOLKOV', 'WEBB', 'YILMAZ',
  'ZIELINSKI', 'ABBOTT', 'BELL', 'CHAN', 'DIALLO', 'EVANS', 'FERRARI', 'GRANT', 'HAAS', 'IVANOV',
  'JANSEN', 'KEANE', 'LOPEZ', 'MARSH', 'NAGY', 'OWUSU', 'PRICE', 'RAMOS', 'STONE', 'TOTH',
  'VIEIRA', 'WOLFF', 'ADEYEMI', 'BERG', 'CRUZ', 'DOYLE', 'ELLIS', 'FOX', 'GALLO', 'HART',
  'INGRAM', 'JOSHI', 'KIM', 'LUND', 'MOSS', 'NASH', 'ORTIZ', 'PIKE', 'RIVA', 'SHAW',
];

/** Eleven names for a club: the same ones every match. */
export function squadNames(teamName: string): string[] {
  return new Rng(hashString(teamName) || 1).shuffle([...SURNAMES]).slice(0, 11);
}
