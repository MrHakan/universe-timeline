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

/**
 * How far along a world is: 0 untouched, 1 an outpost, 2 a colony, 3 a developed world, 4 a world of great
 * cities, 5 a single city from pole to pole.
 */
export type Level = 0 | 1 | 2 | 3 | 4 | 5;
export const levelOf = (p: Planet, people: number, dev: number, tech: number): Level => {
  if (people < 0.004) return 0;
  // Nobody builds a city on gravel.
  if (p.type === 'belt') return people < 0.07 ? 1 : dev > 55 ? 3 : 2;
  const crowd = people * (p.type === 'giant' || p.type === 'ringed' ? 2.5 : 1);
  const v = crowd < 0.07 ? 1 : crowd < 0.7 ? 2 : crowd < 4.5 ? 3 : 4;
  if (p.main && v === 4 && dev > 88 && tech > 6) return 5;
  // Wealth shows: a poor world of the same size has less to look at.
  return Math.max(1, Math.min(4, v + (dev > 78 ? 1 : dev < 22 ? -1 : 0))) as Level;
};

/** Colours of a world: four inks per type, chosen by its own tint. */
export const SKINS: Record<PlanetType, string[][]> = {
  lava: [['#3a1f2b', '#ff6a2e', '#ffc04a', '#5a2c33'], ['#2b2436', '#ff4f2e', '#ff9d5c', '#463a55'], ['#40202a', '#ffae3d', '#ffe08a', '#63333a']],
  rock: [['#a7a3b4', '#7d788c', '#c9c5d3', '#5f5a6d'], ['#b49a8a', '#8a7264', '#d3bfb2', '#6b574c'], ['#8f9aa8', '#687382', '#b6c0cc', '#4d5764'], ['#a98f9f', '#7b6575', '#cbb4c4', '#5d4b58']],
  desert: [['#e6bd6b', '#c98f48', '#f3dda3', '#a06a34'], ['#e09a6a', '#b96b4a', '#f2c49c', '#8e4b36'], ['#d9c58a', '#a88f5a', '#efe4bd', '#7f6a40'], ['#d98fa0', '#a9606f', '#f0bfc8', '#7f4351']],
  ocean: [['#3f8fd0', '#2a6aa8', '#8ccf9a', '#e6d9a0'], ['#37a3a8', '#237479', '#e6d9a0', '#b99a5a'], ['#5a7fe0', '#3b57b0', '#c7a7e8', '#8d6cbd'], ['#2f7fb0', '#1d557e', '#d9e6a0', '#8aa860']],
  garden: [['#4a9bd6', '#2f74b0', '#7fc46e', '#d9c58a'], ['#47a8b0', '#2b7a84', '#c98fd0', '#efd9a8'], ['#5f8fe0', '#3f63b8', '#e0a050', '#a8603f'], ['#3f9f9a', '#27706f', '#a6cf5a', '#5f8a45']],
  ice: [['#dff0fa', '#a9cfe6', '#7fb0d0', '#f7fcff'], ['#e9e6fa', '#bdb3e6', '#9488c8', '#faf8ff'], ['#e0f7ef', '#a8dcc8', '#78b8a2', '#f6fffb']],
  giant: [['#e0a07a', '#b8705c', '#f3d0ac', '#8f4f48'], ['#8fb3e6', '#5f83c4', '#cfe0f7', '#44609c'], ['#d9c08f', '#a98a5a', '#f1e3c2', '#7d6340'], ['#b89ae0', '#8768b8', '#ddc9f5', '#644a90'], ['#7fc4b8', '#4f948c', '#c2ebe2', '#336a66']],
  ringed: [['#e9cf97', '#c09a62', '#f6e7c4', '#8f6c3e'], ['#c9d6ea', '#94a6c8', '#e9f0fa', '#6478a0'], ['#e6b0b8', '#b97884', '#f6d8dc', '#8a525e'], ['#a9d0a0', '#74a06c', '#d5ecd0', '#4f7549']],
  belt: [['#b9aa9a', '#857a70', '#d8ccbf', '#5f574f']],
};
export const skinOf = (p: Planet): string[] => {
  const s = SKINS[p.type];
  return s[Math.floor(p.tint * s.length) % s.length]!;
};

/** "Nanu III" and so on. Belts are not counted and have no name of their own. */
export const worldNames = (planets: Planet[], base: string): string[] => {
  let k = 0;
  return planets.map((p) => (p.type === 'belt' ? '' : `${base} ${roman(++k)}`));
};

export const roman = (n: number): string => ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] ?? String(n);
