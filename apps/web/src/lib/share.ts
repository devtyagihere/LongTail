'use client';

import type { TierId } from '@longtail/shared';
import { TIER_HEX } from './format';

export interface ShareData {
  title: string;
  score: number;
  /** One entry per round: the tier reached, or 0 for a miss. */
  marks: (TierId | 0)[];
  url: string;
}

const BARS = ['·', '▁', '▂', '▃', '▅', '▆', '█'];

export function shareText({ title, score, marks, url }: ShareData): string {
  return [`LONGTAIL ${title}`, `${score} pts`, marks.map((m) => BARS[m]).join(''), url].filter(Boolean).join('\n');
}

/** A 1200×630 picture of the result, drawn on a canvas. */
export async function shareImage({ title, score, marks, url }: ShareData): Promise<Blob> {
  await document.fonts?.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const g = canvas.getContext('2d')!;
  const sans = "'Bricolage Grotesque Variable', sans-serif";
  const mono = "'Martian Mono Variable', monospace";

  g.fillStyle = '#0e0e10';
  g.fillRect(0, 0, 1200, 630);
  g.strokeStyle = '#22222a';
  g.lineWidth = 1;
  for (let x = 0; x <= 1200; x += 60) g.strokeRect(x, -1, 0, 632);
  for (let y = 0; y <= 630; y += 60) g.strokeRect(-1, y, 1202, 0);

  g.fillStyle = '#eeeadf';
  g.font = `800 54px ${sans}`;
  g.fillText('LONGTAIL', 70, 110);
  g.fillStyle = '#9d988e';
  g.font = `500 24px ${mono}`;
  g.fillText(title.toUpperCase(), 70, 152);

  g.fillStyle = '#ff5a36';
  g.font = `800 210px ${sans}`;
  g.fillText(String(score), 62, 370);
  const width = g.measureText(String(score)).width;
  g.fillStyle = '#9d988e';
  g.font = `500 30px ${mono}`;
  g.fillText('PTS', 82 + width, 370);

  // One column per round, taller for rarer answers.
  const slot = Math.min(84, 1060 / Math.max(1, marks.length));
  marks.forEach((mark, i) => {
    const height = mark ? 24 + mark * 22 : 8;
    g.fillStyle = mark ? TIER_HEX[mark - 1]! : '#45454f';
    g.fillRect(70 + i * slot, 560 - height, slot - 14, height);
  });
  g.fillStyle = '#9d988e';
  g.font = `400 22px ${mono}`;
  g.textAlign = 'right';
  g.fillText(url.replace(/^https?:\/\//, ''), 1130, 110);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not draw the image'))), 'image/png'),
  );
}

/** Clipboard with a fallback for plain-http pages (for example a phone on your LAN). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
