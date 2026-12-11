import { drawText, textWidth } from '../engine/font';
import { VIEW_H, VIEW_W } from '../game/config';

/** The two commentators' subtitle colours: lead in white, co-commentator in pale yellow. */
const VOICE_COLORS = ['#ffffff', '#ffe9a0'] as const;
/** Kept clear of the radar in the bottom-right corner. */
const MAX_WIDTH = 220;
const LINE_H = 8;

/** Splits text into lines no wider than `max` pixels. */
export function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const word of text.split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && textWidth(next) > max) {
      lines.push(cur);
      cur = word;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/**
 * What the commentators are saying, like a film subtitle: centred near the
 * bottom of the screen, above `bottom` (the top of the button hints).
 */
export function drawSubtitle(g: CanvasRenderingContext2D, text: string, voice: 0 | 1, bottom = VIEW_H - 4): void {
  const lines = wrap(text.toUpperCase(), MAX_WIDTH);
  const w = Math.max(...lines.map((l) => textWidth(l))) + 10;
  const h = lines.length * LINE_H + 4;
  const x = Math.round(VIEW_W / 2 - w / 2);
  const y = bottom - h;
  g.fillStyle = 'rgba(8,10,20,0.72)';
  g.fillRect(x, y, w, h);
  lines.forEach((l, i) => drawText(g, l, VIEW_W / 2, y + 3 + i * LINE_H, VOICE_COLORS[voice], 1, 'center', null));
}
