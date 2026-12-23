import { describe, expect, it } from 'vitest';
import { reignsOf, warOf } from '../src/lore/deeds';
import { emblemOf } from '../src/lore/emblem';
import { BODIES, bodyOf, customOf, CUSTOMS, leaningOf, peopleOf, PRACTICES, STYLES, styleOf, TENETS } from '../src/lore/people';
import { levelOf, planetsOf, spread } from '../src/lore/planets';
import { DEFAULTS, Timeline } from '../src/sim/timeline';
import { loreEn, loreTr } from '../src/text/lore';

const make = (seed: string) => {
  const t = new Timeline({ settings: { ...DEFAULTS, seed }, acts: [] });
  t.advance(3200);
  return t;
};
const all = ['SOL-2200', 'a', 'b'].map(make);

describe('lore', () => {
  it('names every way of building and every stage of growth in both languages', () => {
    for (const l of [loreEn, loreTr]) {
      expect(new Set(l.styles).size).toBe(STYLES);
      expect([l.levels.length, l.levelText.length, l.ui.mines.length]).toEqual([6, 6, 4]);
    }
  });

  it('shows more on a world the more its people have made of it', () => {
    const seen = new Set<number>();
    for (const t of all) {
      const s = t.now;
      t.world.galaxy.stars.forEach((g, i) => {
        const c = s.civs[s.owner[i]!];
        const ps = planetsOf(t.world.seed, i, g);
        if (!c || c.origin === 'blight') return;
        const people = spread(ps, s.pop[i]!, c.tech);
        ps.forEach((p, k) => {
          const now = levelOf(p, people[k]!, s.dev[i]!, c.tech);
          seen.add(now);
          expect(now === 0).toBe(people[k]! < 0.004);
          expect(levelOf(p, people[k]! * 3, Math.min(130, s.dev[i]! + 40), c.tech + 3)).toBeGreaterThanOrEqual(now);
          if (now === 5) expect(p.main).toBe(true);
        });
      });
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('gives each people its own way of building, and never changes it', () => {
    for (const t of all) {
      const civs = t.now.civs;
      const first = civs.filter((c) => c.origin === 'first' || c.origin === 'late' || c.origin === 'awakened').slice(0, STYLES);
      expect(new Set(first.map((c) => styleOf(civs, c.id))).size).toBe(first.length);
      for (const c of first) expect(styleOf(civs.slice(0, c.id + 1), c.id)).toBe(styleOf(civs, c.id));
    }
  });

  it('has words for everything in both languages', () => {
    for (const l of [loreEn, loreTr]) {
      expect([l.bodies.length, l.customs.length, l.tenets.length, l.practices.length]).toEqual([BODIES, CUSTOMS, TENETS, PRACTICES]);
      for (const list of [l.bodies, l.customs, l.tenets, l.practices]) expect(new Set(list).size).toBe(list.length);
    }
    expect(loreTr.people('Drur', 'x')).toBe('Drurlar, x.');
    expect(loreTr.people('Kaki', 'x')).toBe('Kakiler, x.');
    expect(loreTr.epithet('Grok', 'conqueror')).toBe('Fatih Grok');
    expect(loreEn.epithet('Grok', 'conqueror')).toBe('Grok the Conqueror');
  });

  it('gives every star worlds that match what the simulation knows about it', () => {
    for (const t of all)
      t.world.galaxy.stars.forEach((s, i) => {
        const p = planetsOf(t.world.seed, i, s);
        expect(p.length).toBeGreaterThanOrEqual(3);
        expect(p.length).toBeLessThanOrEqual(8);
        const main = p.filter((x) => x.main);
        expect(main).toHaveLength(1);
        if (s.hab > 0.7) expect(main[0]!.type).toBe('garden');
        if (s.hab < 0.16) expect(main[0]!.type).toBe('rock');
        if (s.rich > 0.58) expect(p.some((x) => x.type === 'belt')).toBe(true);
        expect(planetsOf(t.world.seed, i, s)).toEqual(p);
        for (const tech of [1, 4, 12]) {
          const w = spread(p, 9, tech);
          expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(9);
          expect(Math.max(...w)).toBe(w[p.findIndex((x) => x.main)]);
        }
      });
  });

  it('traces every state to a people with a homeworld, and gives it a flag', () => {
    for (const t of all)
      for (const c of t.now.civs) {
        expect(emblemOf(c).parts.length).toBeGreaterThan(0);
        for (const p of emblemOf(c).parts) expect(p.d).not.toMatch(/NaN|undefined/);
        if (c.origin === 'blight') continue;
        const p = peopleOf(t.now.civs, c.id);
        expect(['first', 'late', 'awakened']).toContain(p.origin);
        expect(bodyOf(p) + customOf(p)).toBeGreaterThanOrEqual(0);
        expect(loreEn.leanings[leaningOf(c.ethos)]).toBeTruthy();
      }
  });

  it('keeps one ruler at a time, without gaps', () => {
    for (const t of all)
      for (const c of t.now.civs) {
        if (c.origin === 'blight') continue;
        const r = reignsOf(t, c.id, t.head);
        expect(r.length).toBeGreaterThan(0);
        r.forEach((x, i) => {
          if (i + 1 < r.length) expect(x.to).toBe(r[i + 1]!.from);
          else expect(x.to).toBe(c.died);
        });
      }
  });

  it('tells wars whose strikes fall between declaration and treaty', () => {
    let strikes = 0;
    for (const t of all)
      for (const e of t.log) {
        if (e.kind !== 'war') continue;
        const w = warOf(t, e, t.head)!;
        strikes += w.strikes.length;
        for (const s of w.strikes) {
          expect(s.e.t).toBeGreaterThanOrEqual(w.from);
          expect(s.e.t).toBeLessThanOrEqual(w.to);
          expect(w.sides[s.side]).toContain(s.e.civs[0]);
        }
        // Asking from the treaty leads back to the same war.
        if (w.end) expect(warOf(t, w.end, t.head)!.war.id).toBe(e.id);
      }
    expect(strikes).toBeGreaterThan(500);
  });
});
