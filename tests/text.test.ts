import { describe, expect, it } from 'vitest';
import { DEFAULTS, Timeline } from '../src/sim/timeline';
import { en } from '../src/text/en';
import { plain } from '../src/text/piece';
import { tr } from '../src/text/tr';
import { possess, suffix, yearLoc } from '../src/text/turkish';

describe('Turkish suffixes', () => {
  it('follows harmony, buffers and hardening', () => {
    const x = (n: string, o = false) => (['gen', 'dat', 'acc', 'abl', 'loc'] as const).map((c) => n + suffix(n, c, o)).join(' ');
    expect(x('Kaki')).toBe("Kaki'nin Kaki'ye Kaki'yi Kaki'den Kaki'de");
    expect(x('Drur')).toBe("Drur'un Drur'a Drur'u Drur'dan Drur'da");
    expect(x('Skulf')).toBe("Skulf'un Skulf'a Skulf'u Skulf'tan Skulf'ta");
    expect(x('Rott')).toBe("Rott'un Rott'a Rott'u Rott'tan Rott'ta");
    expect(x('Deri İmparatorluğu', true)).toBe("Deri İmparatorluğu'nun Deri İmparatorluğu'na Deri İmparatorluğu'nu Deri İmparatorluğu'ndan Deri İmparatorluğu'nda");
    expect(x('Tino Ligi', true)).toBe("Tino Ligi'nin Tino Ligi'ne Tino Ligi'ni Tino Ligi'nden Tino Ligi'nde");
  });
  it('reads years aloud', () => {
    expect([2391, 2400, 2403, 2406, 2410, 2430, 2440, 2460, 2470, 2590, 3000].map(yearLoc)).toEqual(["2391'de", "2400'de", "2403'te", "2406'da", "2410'da", "2430'da", "2440'ta", "2460'ta", "2470'te", "2590'da", "3000'de"]);
  });
});

describe('possessive numbers', () => {
  it('uses the spoken ending', () => {
    expect([36, 38, 40, 41, 42, 50, 53, 60, 71].map(possess)).toEqual(["36'sı", "38'i", "40'ı", "41'i", "42'si", "50'si", "53'ü", "60'ı", "71'i"]);
  });
});

describe('every event can be told', () => {
  it('has a title in both languages and no holes', () => {
    for (const temper of ['balanced', 'chaos'] as const) {
      const t = new Timeline({ settings: { ...DEFAULTS, seed: 'words', temper }, acts: [] });
      t.advance(3200);
      const src = { civ: (i: number) => t.now.civs[i]!, star: (i: number) => t.now.name[i] || t.world.galaxy.stars[i]!.code, faith: (n: string) => t.now.faiths.findIndex((f) => f.name === n), log: t.log };
      for (const e of t.log)
        for (const l of [en, tr]) {
          const x = l.event(e, src);
          const all = `${plain(x.title)} ${plain(x.body)}`;
          expect(plain(x.title).length, `${l.code} ${e.kind}`).toBeGreaterThan(3);
          expect(all, `${l.code} ${e.kind}`).not.toMatch(/undefined|NaN|\[object|  |''/);
        }
    }
  });
});
