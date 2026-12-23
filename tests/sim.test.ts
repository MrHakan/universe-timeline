import { describe, expect, it } from 'vitest';
import { decodeRecipe, encodeRecipe, Timeline } from '../src/sim/timeline';
import type { Settings, Temper } from '../src/sim/galaxy';
import { TPY, type State } from '../src/sim/types';

const settings = (seed: string, x: Partial<Settings> = {}): Settings => ({ seed, stars: 180, civs: 10, temper: 'balanced', ...x });
const make = (seed: string, years: number, x: Partial<Settings> = {}): Timeline => {
  const t = new Timeline({ settings: settings(seed, x), acts: [] });
  t.advance(years * TPY);
  return t;
};
/** A state as plain text, so that two of them can be compared exactly. */
const print = (s: State): string =>
  JSON.stringify(s, (_, v) => (v instanceof Map ? [...v] : ArrayBuffer.isView(v) ? Array.from(v as unknown as ArrayLike<number>) : v));

describe('one seed, one history', () => {
  it('repeats itself exactly', () => {
    const a = make('repeat', 300);
    const b = make('repeat', 300);
    expect(print(a.now)).toBe(print(b.now));
    expect(a.log).toEqual(b.log);
  });

  it('can be rewound to any recorded moment', () => {
    const t = make('rewind', 200);
    const short = make('rewind', 137);
    t.advance(260 * TPY);
    expect(print(t.stateAt(137 * TPY))).toBe(print(short.now));
    // Backwards, forwards, and off a year boundary.
    expect(print(t.stateAt(63 * TPY + 3))).toBe(print(make('rewind', 63.75).now));
    expect(print(t.stateAt(137 * TPY))).toBe(print(short.now));
  });

  it('survives a trip through a link', () => {
    const t = make('link & share?', 120, { stars: 100, civs: 6, temper: 'volatile' });
    const s = t.stateAt(80 * TPY);
    const u = t.intervene(80 * TPY, { type: 'tech', civ: s.live[0]!, sys: -1 });
    u.advance(200 * TPY);
    const back = decodeRecipe(`#${encodeRecipe(u.recipe, 2400)}`)!;
    expect(back.year).toBe(2400);
    const v = new Timeline(back.recipe);
    v.advance(200 * TPY);
    expect(print(v.now)).toBe(print(u.now));
  });

  it('ignores nonsense in a link', () => {
    expect(decodeRecipe('')).toBeNull();
    const r = decodeRecipe('#seed=x&stars=9999&civs=-1&mood=evil&acts=1.golden.99.0_zz_5.nuke.1.1_7.nova.0.99999')!;
    expect(r.recipe.settings).toEqual({ seed: 'x', stars: 180, civs: 10, temper: 'balanced' });
    expect(r.recipe.acts).toHaveLength(2);
    const t = new Timeline(r.recipe);
    expect(() => t.advance(20 * TPY)).not.toThrow();
  });
});

describe('branching', () => {
  it('leaves the original alone and shares everything before the split', () => {
    const t = make('branch', 300);
    const before = print(t.now);
    const at = 150 * TPY;
    const target = t.stateAt(at).live[0]!;
    const u = t.intervene(at, { type: 'golden', civ: target, sys: -1 });
    u.advance(300 * TPY);
    expect(print(t.now)).toBe(before);
    const n = t.after(at);
    expect(u.log.slice(0, n)).toEqual(t.log.slice(0, n));
    expect(u.log[u.forkEvent]!.kind).toBe('act');
    expect(print(u.now)).not.toBe(before);
  });

  it('traces later events back to what the observer did', () => {
    let traced = 0;
    for (const seed of ['a', 'b', 'c']) {
      const t = make(seed, 200);
      const u = t.intervene(100 * TPY, { type: 'revolt', civ: t.stateAt(100 * TPY).live[1]!, sys: -1 });
      u.advance(300 * TPY);
      traced += u.aftermath(u.forkEvent).length;
      for (const id of u.aftermath(u.forkEvent)) expect(u.log[id]!.t).toBeGreaterThanOrEqual(u.log[u.forkEvent]!.t);
    }
    expect(traced).toBeGreaterThan(12);
  });

  it('counts only what never happened in the original', () => {
    const t = make('count', 240);
    const u = t.intervene(100 * TPY, { type: 'nova', civ: -1, sys: t.stateAt(100 * TPY).civs[t.stateAt(100 * TPY).live[0]!]!.capital });
    u.advance(240 * TPY);
    expect(t.differs(t.head)).toBe(0);
    expect(u.differs(100 * TPY)).toBe(0);
    const soon = u.differs(130 * TPY);
    const later = u.differs(240 * TPY);
    expect(later).toBeGreaterThan(soon);
    expect(later).toBeLessThan(u.log.length - u.after(100 * TPY));
  });

  it('changes nothing far away until a cause gets there', () => {
    const t = make('ripple', 160, { stars: 260, civs: 14 });
    const at = 60 * TPY;
    const s = t.stateAt(at);
    const st = t.world.galaxy.stars;
    const hit = s.civs[s.live[0]!]!;
    const u = t.intervene(at, { type: 'nova', civ: -1, sys: hit.capital });
    u.advance(at + 8);
    const v = t.stateAt(at + 8);
    let same = 0;
    let far = 0;
    st.forEach((x, i) => {
      if (Math.hypot(x.x - st[hit.capital]!.x, x.z - st[hit.capital]!.z) < 80 || v.owner[i]! < 0) return;
      far++;
      if (v.owner[i] === u.now.owner[i] && Math.abs(v.pop[i]! - u.now.pop[i]!) < 1e-9) same++;
    });
    expect(far).toBeGreaterThan(5);
    expect(same / far).toBeGreaterThan(0.9);
  });
});

describe('a history worth reading', () => {
  const seeds = ['SOL-2200', 'a', 'b', 'c', 'd', 'e'];
  const all = seeds.map((s) => make(s, 1000));

  it('never runs dry: every century has several powers and something happening', () => {
    for (const t of all)
      for (let c = 1; c < 10; c++) {
        const s = t.stateAt(c * 100 * TPY);
        expect(s.live.length, `${t.world.settings.seed} ${c}`).toBeGreaterThanOrEqual(3);
        const from = t.after(c * 100 * TPY);
        const to = t.after((c + 1) * 100 * TPY);
        expect(t.log.slice(from, to).filter((e) => e.imp >= 3).length, `${t.world.settings.seed} ${c}`).toBeGreaterThan(8);
      }
  });

  it('keeps every quantity within bounds', () => {
    for (const t of all) {
      const s = t.now;
      for (const id of s.live) {
        const c = s.civs[id]!;
        for (const v of [c.tech, c.fleet, c.money, c.stab, c.vigor, c.pop, c.dev]) expect(Number.isFinite(v)).toBe(true);
        expect(c.stab).toBeGreaterThanOrEqual(0);
        expect(c.stab).toBeLessThanOrEqual(100);
        expect(c.tech).toBeLessThan(25);
      }
      const people = s.pop.reduce((a, b) => a + b, 0);
      expect(people).toBeGreaterThan(200);
      expect(people).toBeLessThan(180 * 40);
    }
  });

  it('gives causes that exist and came first', () => {
    for (const t of all)
      t.log.forEach((e, i) => {
        expect(e.id).toBe(i);
        for (const b of e.because) {
          expect(b).toBeLessThan(i);
          expect(b).toBeGreaterThanOrEqual(0);
        }
      });
  });

  it('explains most of what matters', () => {
    for (const t of all) {
      const big = t.log.filter((e) => e.imp >= 3 && e.t > 50 * TPY);
      expect(big.filter((e) => e.because.length).length / big.length).toBeGreaterThan(0.75);
    }
  });

  it('records runs that match the state', () => {
    const t = all[0]!;
    for (const y of [40, 333, 777]) {
      const s = t.stateAt(y * TPY);
      const o = new Array<number>(s.owner.length).fill(-1);
      const r = t.owners;
      for (let i = 0; i < r.star.length; i++) if (r.from[i]! <= s.t && (r.to[i]! < 0 || r.to[i]! > s.t)) o[r.star[i]!] = r.who[i]!;
      expect(o).toEqual([...s.owner]);
    }
  });

  it('works in every mood and size', () => {
    for (const temper of ['calm', 'balanced', 'volatile', 'chaos'] as Temper[])
      for (const [stars, civs] of [[100, 6], [260, 14]] as const) {
        const t = make('mood', 400, { temper, stars, civs });
        expect(t.now.live.length).toBeGreaterThan(1);
        expect(t.world.galaxy.stars).toHaveLength(stars);
      }
  });
});
