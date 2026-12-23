import { describe, expect, it } from 'vitest';
import { Cosmos } from '../src/sim/cosmos';
import { DEFAULTS, decodeRecipe, encodeRecipe, Timeline } from '../src/sim/timeline';
import { berths, GALAXIES, galaxyName, memberSettings, shapeOf } from '../src/sim/universe';

describe('universe', () => {
  it('has galaxies of every shape, all reachable by lanes', () => {
    const shapes = new Set<string>();
    for (let k = 0; k < GALAXIES; k++) {
      const s = memberSettings(DEFAULTS, k);
      const g = new Timeline({ settings: s, acts: [] }).world.galaxy;
      shapes.add(g.shape);
      expect(g.stars).toHaveLength(s.stars);
      const seen = new Set([0]);
      for (const i of seen) for (const j of g.lanes[i]!) seen.add(j);
      expect(seen.size).toBe(s.stars);
    }
    expect(shapes.size).toBe(5);
    expect(shapeOf('anything at all')).toBe('spiral');
    expect(new Set(Array.from({ length: GALAXIES }, (_, k) => galaxyName(memberSettings(DEFAULTS, k).seed))).size).toBe(GALAXIES);
  });

  it('keeps galaxies apart from each other', () => {
    for (const seed of ['SOL-2200', 'a', 'b', 'c']) {
      const b = berths(seed);
      expect(b).toHaveLength(GALAXIES);
      for (let i = 0; i < b.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(b[i]!.x - b[j]!.x, b[i]!.z - b[j]!.z)).toBeGreaterThan(150);
    }
  });

  it('writes neighbouring histories a little at a time and gets the same result', () => {
    const c = new Cosmos({ ...DEFAULTS, stars: 100, civs: 6 });
    let n = 0;
    while (!c.work(400, 4)) expect(++n).toBeLessThan(5000);
    for (const k of [1, 5]) {
      const alone = new Timeline({ settings: memberSettings(c.first, k), acts: [] });
      alone.advance(400);
      expect(c.line(k).head).toBe(400);
      expect(c.line(k).log).toEqual(alone.log);
    }
  });

  it('can be linked to, even with the longest seed', () => {
    const s = memberSettings({ ...DEFAULTS, seed: 'x'.repeat(40) }, 12);
    expect(decodeRecipe(encodeRecipe({ settings: s, acts: [] }))!.recipe.settings).toEqual(s);
    expect(decodeRecipe(`seed=${'y'.repeat(60)}`)!.recipe.settings.seed).toHaveLength(40);
  });
});
