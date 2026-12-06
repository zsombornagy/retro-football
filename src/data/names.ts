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

function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function squadNames(teamName: string): string[] {
  let h = 0;
  for (const c of teamName) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = seeded(h);
  const pool = [...SURNAMES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 11);
}
