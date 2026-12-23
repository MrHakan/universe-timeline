import type { Star } from '../sim/galaxy';
import { hash, Rng } from '../sim/rng';

/**
 * Worlds around each star. None of this feeds back into the simulation: it spells out what the star's
 * habitability and riches already say, so published histories stay exactly as they were.
 */
export type PlanetType = 'lava' | 'rock' | 'desert' | 'ocean' | 'garden' | 'ice' | 'giant' | 'ringed' | 'belt';

export interface Planet {
  type: PlanetType;
  /** Drawing size, 0.25–1. */
  size: number;
  moons: number;
  /** Where most people of the system live, once anyone does. */
  main: boolean;
  /** How early people spread here from the main world; higher is later, 0 is the main world. */
  turn: number;
  tint: number;
}

export const planetsOf = (seed: number, i: number, s: Star): Planet[] => {
  const r = new Rng(hash(seed, i, 51));
  const n = 3 + r.int(5);
  const at = Math.min(n - 1, 1 + r.int(3));
  const main: PlanetType = s.hab > 0.7 ? 'garden' : s.hab > 0.48 ? (r.next() < 0.6 ? 'ocean' : 'garden') : s.hab > 0.3 ? 'desert' : s.hab > 0.16 ? 'ice' : 'rock';
  const out: Planet[] = [];
  for (let k = 0; k < n; k++) {
    const u = r.next();
    const type: PlanetType =
      k === at ? main
      : k < at ? (k === 0 && u < 0.5 ? 'lava' : u < 0.7 ? 'rock' : 'desert')
      : k === at + 1 ? (u < 0.4 ? 'giant' : u < 0.7 ? 'desert' : 'ice')
      : u < 0.34 ? 'giant' : u < 0.58 ? 'ringed' : 'ice';
    const big = type === 'giant' || type === 'ringed';
    out.push({ type, size: big ? r.range(0.72, 1) : r.range(0.26, 0.5), moons: big ? 2 + r.int(12) : r.int(3), main: k === at, turn: 0, tint: r.next() });
  }
  // A rich star has something to dig in.
  if (s.rich > 0.58) out.splice(Math.min(out.length, at + 1 + r.int(2)), 0, { type: 'belt', size: 0.4, moons: 0, main: false, turn: 0, tint: r.next() });
  const m = out.findIndex((p) => p.main);
  out
    .map((p, k) => ({ p, far: Math.abs(k - m) + (p.type === 'lava' ? 3 : 0) }))
    .filter((x) => !x.p.main)
    .sort((a, b) => a.far - b.far)
    .forEach((x, k) => (x.p.turn = k + 1));
  return out;
};

/** How many people live on each world, given the system's total and its owner's technology. */
export const spread = (planets: Planet[], people: number, tech: number): number[] => {
  const reach = Math.floor(Math.max(0, tech - 1.4) * 0.9);
  const w = planets.map((p) => (p.main ? 1 : p.turn <= reach ? (p.type === 'giant' || p.type === 'ringed' ? 0.05 : p.type === 'belt' ? 0.04 : p.type === 'lava' ? 0.02 : 0.13) / Math.sqrt(p.turn) : 0));
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  return w.map((v) => (v / sum) * people);
};

export const roman = (n: number): string => ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] ?? String(n);
