import { INK_COUNT } from '../sim/inks';
import type { Civ } from '../sim/types';

/**
 * Printed inks on chart blue. The ground is the blue of old star charts, so no ink sits near that hue,
 * and every ink is light enough to carry dark lettering.
 */
export const GROUND = '#1f2f7a';
export const DEEP = '#141d52';
export const PAPER = '#eef1fb';
export const INKDARK = '#10173f';
export const SIGNAL = '#ffd23d';
export const WAR = '#ff4f2e';
export const VOID = '#070a1c';

type Oklch = [number, number, number];
const INKS: Oklch[] = [
  [0.74, 0.15, 28], [0.83, 0.14, 88], [0.8, 0.11, 168], [0.77, 0.12, 318], [0.68, 0.16, 48], [0.84, 0.08, 222],
  [0.72, 0.14, 142], [0.9, 0.05, 90], [0.66, 0.16, 5], [0.7, 0.1, 196], [0.85, 0.15, 118], [0.83, 0.08, 20],
  [0.6, 0.13, 35], [0.62, 0.1, 118], [0.66, 0.15, 340], [0.9, 0.06, 165], [0.78, 0.13, 62], [0.58, 0.09, 172],
  [0.88, 0.05, 330], [0.67, 0.1, 80], [0.76, 0.16, 130], [0.72, 0.1, 295], [0.56, 0.12, 350], [0.75, 0.05, 210],
];

const hex = ([L, C, h]: Oklch): string => {
  const a = C * Math.cos((h * Math.PI) / 180);
  const b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const f = (x: number) => {
    const v = Math.min(1, Math.max(0, x));
    return Math.round((v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)}${f(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)}${f(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)}`;
};

export const INK: string[] = INKS.map(hex);
if (INK.length !== INK_COUNT) throw new Error('palette and simulation disagree about the number of inks');

export const inkOf = (c: Civ | undefined): string => (!c ? '#5b6bb0' : c.ink < 0 ? VOID : INK[c.ink]!);

export const rgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
export const mixHex = (a: string, b: string, k: number): string => {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x.map((v, i) => Math.round((v + (y[i]! - v) * k) * 255).toString(16).padStart(2, '0')).join('')}`;
};

export const STAR_TINT = ['#a9c4ff', '#c3d5ff', '#eaf0ff', '#fff6dc', '#ffe9a8', '#ffc78a', '#ff9f80'];
