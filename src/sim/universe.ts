import type { Settings, Shape, Temper } from './galaxy';
import { makeName, LANGUAGES } from './names';
import { cos, hash, hashText, Rng, sin } from './rng';

/**
 * A universe is a handful of galaxies around the one a seed names. The others are ordinary galaxies whose
 * seed is the first one's with a number behind it, "SOL-2200~3", so each can be opened and shared by itself.
 */
export const GALAXIES = 13;

export const baseOf = (seed: string): string => seed.split('~')[0]!;
export const memberOf = (seed: string): number => {
  const m = /~(\d{1,2})$/.exec(seed);
  return m ? +m[1]! : 0;
};

const SHAPES: Shape[] = ['spiral', 'barred', 'elliptical', 'ring', 'irregular'];
export const shapeOf = (seed: string): Shape => {
  const k = memberOf(seed);
  // Walk through the kinds, so that every universe has some of each.
  return k ? SHAPES[(k + (hashText(baseOf(seed)) % 5)) % 5]! : 'spiral';
};

export const memberSettings = (first: Settings, k: number): Settings => {
  if (!k) return { ...first, seed: baseOf(first.seed) };
  const seed = `${baseOf(first.seed)}~${k}`;
  const h = hashText(seed);
  return {
    seed,
    stars: [100, 100, 180, 180, 260][hash(h, 1) % 5]!,
    civs: [6, 10, 10, 14][hash(h, 2) % 4]!,
    temper: (['calm', 'balanced', 'balanced', 'volatile', 'chaos'] as Temper[])[hash(h, 3) % 5]!,
  };
};

export const galaxyName = (seed: string): string => {
  const h = hashText(`galaxy ${seed}`);
  return makeName(h, h % LANGUAGES.length, 'world', new Set());
};

export interface Berth {
  x: number;
  y: number;
  z: number;
  /** How the disc leans. */
  tilt: number;
  turn: number;
  size: number;
}
/** Where each galaxy floats. The first is in the middle, the rest around it with room to spare. */
export const berths = (base: string): Berth[] => {
  const r = new Rng(hash(hashText(base), 71));
  const out: Berth[] = [{ x: 0, y: 0, z: 0, tilt: 0, turn: 0, size: 1.15 }];
  for (let k = 1; k < GALAXIES; k++) {
    const a = k * 2.399963 + r.range(-0.25, 0.25);
    const d = 196 * Math.sqrt(k + 0.9) + r.range(-14, 14);
    out.push({ x: cos(a) * d, y: r.range(-60, 60), z: sin(a) * d * 0.9, tilt: r.range(0.06, 0.5) * (r.next() < 0.5 ? -1 : 1), turn: r.range(0, 6.28), size: r.range(0.86, 1.28) });
  }
  return out;
};
