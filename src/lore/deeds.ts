import type { Timeline } from '../sim/timeline';
import { TPY, type Ev, type Trait } from '../sim/types';

export type Epithet = 'founder' | 'last' | 'conqueror' | 'unlucky' | 'builder' | 'learned' | 'golden' | 'brief' | 'long' | 'peaceful';

export interface Reign {
  e: Ev;
  name: string;
  trait: Trait;
  from: number;
  /** -1 while still in power. */
  to: number;
  wars: number;
  won: number;
  lost: number;
  works: number;
  golden: boolean;
  first: boolean;
  epithet: Epithet | null;
}

/** Everyone who led a state up to moment `at`, with what happened to it while they did. */
export const reignsOf = (t: Timeline, id: number, at: number): Reign[] => {
  const out: Reign[] = [];
  const civ = t.now.civs[id]!;
  let r: Reign | null = null;
  for (let i = Math.max(0, civ.bornEvent); i < t.log.length; i++) {
    const e = t.log[i]!;
    if (e.t > at) break;
    const k = e.civs.indexOf(id);
    if (k < 0) continue;
    if (e.kind === 'ruler') {
      if (r) r.to = e.t;
      r = { e, name: String(e.p.name), trait: e.p.trait as Trait, from: e.t, to: -1, wars: 0, won: 0, lost: 0, works: 0, golden: false, first: false, epithet: null };
      out.push(r);
      continue;
    }
    if (!r) continue;
    const n = Number(e.p.n ?? 0);
    if (e.kind === 'war' && k === 0) r.wars++;
    else if ((e.kind === 'peace' && e.p.won) || e.kind === 'annex' || e.kind === 'reunify' || e.kind === 'defect' || e.kind === 'union') {
      if (k === 0) r.won += n;
      else r.lost += n;
    } else if ((e.kind === 'secede' || e.kind === 'restore' || e.kind === 'civil') && k === 1) r.lost += n;
    else if (e.kind === 'work') r.works++;
    else if (e.kind === 'golden') r.golden = true;
    else if (e.kind === 'first') r.first = true;
  }
  const died = civ.died >= 0 && civ.died <= at;
  if (r && died) r.to = civ.died;
  out.forEach((x, i) => {
    const years = ((x.to < 0 ? at : x.to) - x.from) / TPY;
    x.epithet =
      i === 0 && x.e.p.how === 'founder' ? 'founder'
      : died && i === out.length - 1 ? 'last'
      : x.won >= 10 && x.won > x.lost ? 'conqueror'
      : x.lost >= 10 && x.lost > x.won ? 'unlucky'
      : x.works ? 'builder'
      : x.first ? 'learned'
      : x.golden ? 'golden'
      : x.to >= 0 && years < 2.5 ? 'brief'
      : years >= 36 ? 'long'
      : years >= 14 && !x.wars && !x.lost ? 'peaceful'
      : null;
  });
  return out;
};

export interface Strike {
  e: Ev;
  /** 0 when the attacker's side struck, 1 when the defender's side did. */
  side: 0 | 1;
  capital: boolean;
}
export interface WarStory {
  war: Ev;
  sides: [number[], number[]];
  strikes: Strike[];
  end: Ev | null;
  from: number;
  to: number;
}

/** The war an event belongs to, told from declaration to treaty, as far as it had gone by moment `at`. */
export const warOf = (t: Timeline, e: Ev, at: number): WarStory | null => {
  const war = e.kind === 'war' ? e : ['take', 'capital', 'peace', 'annex', 'reunify'].includes(e.kind) ? t.log[e.because[0] ?? -1] : undefined;
  if (!war || war.kind !== 'war') return null;
  const ids = (v: string | number | undefined) => String(v ?? '').split(',').filter(Boolean).map(Number);
  const sides: [number[], number[]] = [[war.civs[0]!, ...ids(war.p.helpA)], [war.civs[1]!, ...ids(war.p.helpB)]];
  const strikes: Strike[] = [];
  let end: Ev | null = null;
  for (const i of t.led[war.id]!) {
    const x = t.log[i]!;
    if (x.t > at || x.because[0] !== war.id) continue;
    if (x.kind === 'take' || x.kind === 'capital') strikes.push({ e: x, side: sides[1].includes(x.civs[0]!) ? 1 : 0, capital: x.kind === 'capital' });
    else if (x.kind === 'peace' || x.kind === 'annex' || x.kind === 'reunify') end = x;
  }
  return { war, sides, strikes, end, from: war.t, to: end ? end.t : Math.max(war.t + 1, strikes.length ? strikes[strikes.length - 1]!.e.t : 0, Math.min(at, war.t + 40 * TPY)) };
};
