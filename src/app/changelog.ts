import source from '../../CHANGELOG.md?raw';
import { CHAR_W } from '../engine/font';

/**
 * The changelog shown in the game, read straight from CHANGELOG.md at build
 * time so the two never disagree. Only the version sections are used.
 */
export interface Release {
  version: string;
  date: string;
  /** One entry per bullet point, as plain text. */
  items: string[];
}

/** Characters the pixel font can't draw are swapped or dropped. */
function plain(s: string): string {
  return s
    .replace(/\*\*|`|_/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[^A-Za-z0-9 \-:.!?'/<>+,()*=%]/g, '')
    .trim();
}

export function parseChangelog(md: string): Release[] {
  const out: Release[] = [];
  let item: string[] | null = null;
  const flush = () => {
    if (item && out.length) out[out.length - 1].items.push(plain(item.join(' ')));
    item = null;
  };
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd();
    const head = /^## (\S+)(?: \(([^)]*)\))?/.exec(line);
    if (head) {
      flush();
      out.push({ version: head[1], date: head[2] ?? '', items: [] });
    } else if (/^- /.test(line)) {
      flush();
      item = [line.slice(2)];
    } else if (item && /^\s+\S/.test(line)) {
      item.push(line.trim());
    } else {
      flush();
    }
  }
  flush();
  return out;
}

/** Splits text into lines no wider than `width` pixels in the pixel font. */
export function wrap(text: string, width: number): string[] {
  const max = Math.floor(width / CHAR_W);
  const lines: string[] = [];
  let cur = '';
  for (const word of text.split(/\s+/)) {
    if (!word) continue;
    if (cur && cur.length + 1 + word.length > max) {
      lines.push(cur);
      cur = word;
    } else {
      cur = cur ? `${cur} ${word}` : word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export const RELEASES: readonly Release[] = parseChangelog(source);
/** The newest version in the changelog. */
export const LATEST = RELEASES[0]?.version ?? '';
