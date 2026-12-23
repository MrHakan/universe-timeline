import { hashText, hash } from '../sim/rng';
import type { Civ, Gov } from '../sim/types';
import { INKDARK, inkOf, mixHex, PAPER, VOID } from '../view/palette';

export interface Part {
  d: string;
  fill: string;
}
export interface Emblem {
  key: string;
  field: string;
  parts: Part[];
}

/** Everything is drawn in a square of 100 by 100. */
const C = 50;
const pt = (r: number, a: number, cx = C, cy = C): string => `${(cx + r * Math.sin(a)).toFixed(1)} ${(cy - r * Math.cos(a)).toFixed(1)}`;
const TAU = Math.PI * 2;
const poly = (n: number, r: number, turn = 0, cx = C, cy = C): string => `M${Array.from({ length: n }, (_, i) => pt(r, (i / n) * TAU + turn, cx, cy)).join('L')}Z`;
const star = (n: number, r: number, q: number, turn = 0): string => `M${Array.from({ length: n * 2 }, (_, i) => pt(i % 2 ? r * q : r, (i / (n * 2)) * TAU + turn)).join('L')}Z`;
const disc = (r: number, cx = C, cy = C): string => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/** How the cloth is divided. It belongs to the name, so a state that returns flies its old colours. */
const FIELDS: string[] = [
  '',
  'M50 0H100V100H50Z',
  'M0 0H100V30H0Z',
  'M0 70H100V100H0Z',
  'M0 0H46L100 54V100H54L0 46Z',
  'M0 0L46 50L0 100Z',
  'M0 0H100V100H0ZM13 13V87H87V13Z',
  'M50 0H100V50H50ZM0 50H50V100H0Z',
  'M36 0H64V100H36Z',
  'M0 100L50 50L100 100Z',
  'M0 0H22V100H0ZM78 0H100V100H78Z',
  'M0 0H100L0 100Z',
];

/** What it carries. That belongs to the way it is governed, so a revolution changes it. */
const charge = (g: Gov, k: number): string => {
  switch (g) {
    case 'crown': {
      const n = 5 + (k % 4);
      return `${star(n, 35, 0.56)}${disc(9)}`;
    }
    case 'republic': {
      const n = 5 + (k % 5);
      return `${Array.from({ length: n }, (_, i) => disc(6.6, +(C + 25 * Math.sin((i / n) * TAU)).toFixed(1), +(C - 25 * Math.cos((i / n) * TAU)).toFixed(1))).join('')}${disc(9)}`;
    }
    case 'league': {
      const n = 2 + (k % 2);
      const off = n === 2 ? 12 : 13;
      return Array.from({ length: n }, (_, i) => {
        const a = (i / n) * TAU + (n === 2 ? Math.PI / 2 : 0);
        const x = +(C + off * Math.sin(a)).toFixed(1);
        const y = +(C - off * Math.cos(a)).toFixed(1);
        return `${disc(20, x, y)}${disc(12.5, x, y)}`;
      }).join('');
    }
    case 'synod': {
      const n = 8 + (k % 3) * 4;
      const rays = Array.from({ length: n }, (_, i) => {
        const a = (i / n) * TAU;
        return `M${pt(20, a - 0.12)}L${pt(36, a)}L${pt(20, a + 0.12)}Z`;
      }).join('');
      return `${rays}${disc(17)}${disc(9)}`;
    }
    case 'directorate': {
      const n = [6, 4, 3, 8][k % 4]!;
      return `${poly(n, 35)}${poly(n, 25.5)}${poly(n, 17, Math.PI / n)}`;
    }
    case 'host': {
      const n = 2 + (k % 2);
      return Array.from({ length: n }, (_, i) => {
        const y = (n === 2 ? 27 : 19) + i * 21;
        return `M50 ${y}L80 ${y + 24}V${y + 37}L50 ${y + 13}L20 ${y + 37}V${y + 24}Z`;
      }).join('');
    }
  }
};

const cache = new Map<string, Emblem>();
export const emblemOf = (c: Civ): Emblem => {
  const key = c.origin === 'blight' ? `blight-${c.root}` : `${c.root}|${c.gov}|${c.ink}`;
  let e = cache.get(key);
  if (e) return e;
  if (c.origin === 'blight') e = { key, field: VOID, parts: [{ d: star(9, 40, 0.3, 0.2), fill: '#ff4f2e' }, { d: disc(8), fill: VOID }] };
  else {
    const h = hashText(c.root);
    const ink = inkOf(c);
    const second = hash(h, 1) % 2 ? mixHex(ink, PAPER, 0.62) : mixHex(ink, INKDARK, 0.42);
    const parts: Part[] = [];
    const d = FIELDS[hash(h, 2) % FIELDS.length]!;
    if (d) parts.push({ d, fill: second });
    parts.push({ d: charge(c.gov, hash(h, 3) % 16), fill: INKDARK });
    e = { key, field: ink, parts };
  }
  cache.set(key, e);
  return e;
};

/** Draw onto a canvas, with its middle at x, y. */
export const paintEmblem = (c: CanvasRenderingContext2D, e: Emblem, x: number, y: number, size: number): void => {
  c.save();
  c.translate(x - size / 2, y - size / 2);
  c.scale(size / 100, size / 100);
  c.fillStyle = e.field;
  c.fillRect(0, 0, 100, 100);
  for (const p of e.parts) {
    c.fillStyle = p.fill;
    c.fill(new Path2D(p.d), 'evenodd');
  }
  c.strokeStyle = INKDARK;
  c.lineWidth = 4;
  c.strokeRect(0, 0, 100, 100);
  c.restore();
};
