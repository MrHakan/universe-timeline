import { hash } from '../sim/rng';
import type { Civ, Ethos } from '../sim/types';

export const BODIES = 12;
export const CUSTOMS = 12;
export const TENETS = 10;
export const PRACTICES = 8;

/**
 * States come and go, peoples remain. A breakaway republic is still made of the people who first left
 * some other homeworld, so follow the line back to a state that began with its own species.
 */
export const peopleOf = (civs: Civ[], id: number): Civ => {
  let c = civs[id]!;
  for (let k = 0; k < 200; k++) {
    const first = civs.find((x) => x.root === c.root && x.origin !== 'blight') ?? c;
    if (first.origin === 'first' || first.origin === 'late' || first.origin === 'awakened' || first.parent < 0) return first;
    c = civs[first.parent]!;
  }
  return c;
};

export const bodyOf = (people: Civ): number => hash(people.key, 61) % BODIES;
export const customOf = (people: Civ): number => hash(people.key, 62) % CUSTOMS;

export type Leaning = `${keyof Ethos}${'+' | '-'}`;
/** The one thing outsiders would mention first about a state. */
export const leaningOf = (e: Ethos): Leaning => {
  let best: keyof Ethos = 'war';
  for (const k of ['trade', 'zeal', 'open', 'learn'] as const) if (Math.abs(e[k]) > Math.abs(e[best])) best = k;
  return `${best}${e[best] >= 0 ? '+' : '-'}`;
};

export const tenetOf = (seed: number, faith: number): number => hash(seed, faith, 63) % TENETS;
export const practiceOf = (seed: number, faith: number): number => hash(seed, faith, 64) % PRACTICES;
