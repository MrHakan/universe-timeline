/**
 * Two kinds of chance.
 *
 * `roll` is stateless: the same question ("does the ruler of civ 4 die in tick 812?") always gets the
 * same answer for a seed. Nothing is drawn from a shared sequence, so changing one thing in the galaxy
 * does not reshuffle the luck of everything else. When two timelines differ, it is because of causes.
 *
 * `Rng` is an ordinary sequence, used only while building the galaxy and inventing names.
 */

const mix = (h: number, k: number): number => {
  k = Math.imul(k, 0xcc9e2d51);
  k = (k << 15) | (k >>> 17);
  k = Math.imul(k, 0x1b873593);
  h ^= k;
  h = (h << 13) | (h >>> 19);
  return (Math.imul(h, 5) + 0xe6546b64) | 0;
};

const fin = (h: number): number => {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

export const hash = (a: number, b = 0, c = 0, d = 0): number => fin(mix(mix(mix(mix(0x9747b28c, a), b), c), d));

/** A number in [0, 1) that depends only on its arguments. */
export const roll = (seed: number, tick: number, salt: number, a = 0, b = 0): number =>
  fin(mix(mix(mix(mix(mix(0x9747b28c, seed), tick), salt), a), b)) / 4294967296;

export const hashText = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return fin(h);
};

export class Rng {
  constructor(private s: number) {
    this.s = s >>> 0 || 1;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  range(a: number, b: number): number {
    return a + this.next() * (b - a);
  }
  pick<T>(xs: readonly T[]): T {
    return xs[this.int(xs.length)] as T;
  }
  /** Sum of three uniforms: close enough to a bell curve, and only uses exact arithmetic. */
  bell(): number {
    return (this.next() + this.next() + this.next()) * (2 / 3) - 1;
  }
}

/**
 * Sine and cosine from plain multiplication. `Math.sin` may differ in the last digit between browsers,
 * and a shared link has to open the same galaxy everywhere.
 */
export const sin = (x: number): number => {
  const TAU = 6.283185307179586;
  x -= Math.floor(x / TAU + 0.5) * TAU;
  if (x > 1.5707963267948966) x = 3.141592653589793 - x;
  else if (x < -1.5707963267948966) x = -3.141592653589793 - x;
  const q = x * x;
  return x * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - q / 110)))));
};
export const cos = (x: number): number => sin(x + 1.5707963267948966);

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
/** Squared by multiplying: raising to a power is not guaranteed to round the same way everywhere. */
export const sq = (v: number): number => v * v;
