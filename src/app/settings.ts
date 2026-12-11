import { TEAMS } from '../data/teams';
import type { SchemeId } from '../game/control/schemes';

/** Which side each device plays on: -1 home, 0 not playing, 1 away. */
export type Side = -1 | 0 | 1;

/** Everything the player can choose, saved in the browser between visits. */
export interface Settings {
  /** Team indices into TEAMS. */
  home: number;
  away: number;
  /** Index into HALF_OPTIONS. */
  halfIdx: number;
  /** CPU difficulty, index into CPU_LEVELS. */
  level: number;
  muted: boolean;
  music: boolean;
  /** Button reminders at the bottom of the screen during a match. */
  hints: boolean;
  /** Spoken commentary (where the browser can speak). */
  commentary: boolean;
  /** Show what the commentators say as subtitles. */
  subtitles: boolean;
  controls: SchemeId;
  /** Side per device id. */
  sides: Record<string, Side>;
  /** The newest version whose "what's new" page has been opened. */
  seenVersion: string;
}

/** Real seconds per half. */
export const HALF_OPTIONS = [60, 120, 180, 300];

const STORAGE_KEY = 'pixel-pitch-settings';

const DEFAULTS: Settings = {
  home: 0, away: 1, halfIdx: 1, level: 1, muted: false, music: true, hints: true, commentary: true, subtitles: true, controls: 'modern', sides: { kb1: -1 }, seenVersion: '',
};

/** Loads saved settings, repairing anything out of range (an old save, a hand-edited one). */
export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const s = { ...structuredClone(DEFAULTS), ...(JSON.parse(raw) as Partial<Settings>) };
    const index = (v: number, n: number) => Math.min(Math.max(0, v | 0), n - 1);
    s.home = index(s.home, TEAMS.length);
    s.away = index(s.away, TEAMS.length);
    s.halfIdx = index(s.halfIdx, HALF_OPTIONS.length);
    if (s.controls !== 'classic') s.controls = 'modern';
    if (typeof s.seenVersion !== 'string') s.seenVersion = '';
    return s;
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Storage may be unavailable (private mode); settings just won't persist.
  }
}
