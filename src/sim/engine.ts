import { shapeOf } from './universe';
import { makeGalaxy, type Galaxy, type Settings, type Temper } from './galaxy';
import { LANGUAGES, makeName, type NameKind } from './names';
import { clamp, hash, hashText, roll, sq } from './rng';
import {
  BLIGHTS, cloneState, GOVS, relKey, TPY, TRAITS, WORKS, YEAR0,
  type Act, type Blight, type BlightType, type Civ, type EraType, type Ethos, type Ev, type EventKind, type Gov, type Grounds,
  type Mark, type Origin, type Rel, type Ruler, type State, type Trait, type War, type World, type WorkType,
} from './types';
import { INK_COUNT } from './inks';

/** Salts keep unrelated questions from sharing an answer. */
const enum D {
  Colony = 1, ColonyPick, Drift, Incident, IncidentKind, War, Side, Fight, Front, Atk, Def, Loss, Death, Succession, Split, Shatter, Revolt,
  Secede, Golden, GoldenLen, Work, WorkPick, Prophet, Spread, Schism, Plague, Infect, Dig, DigWhat, Concord, Resolve, Vote, Crash, BlightGo, BlightType,
  BlightGrow, BlightHit, Late, Ally, Unally, Union, Peace, Join, NewGov, Term, Coalition, Fleet, Ruler, Ethos, Dark, PlagueSev, Conv, Awaken,
}

const TEMPER: Record<Temper, { war: number; woe: number; open: number }> = {
  calm: { war: 0.55, woe: 0.6, open: 8 },
  balanced: { war: 1, woe: 1, open: 0 },
  volatile: { war: 1.5, woe: 1.35, open: -6 },
  chaos: { war: 2.2, woe: 1.8, open: -14 },
};

const GOV_CAP: Record<Gov, number> = { crown: 2, republic: 0, league: 1, synod: 1, directorate: 1, host: 3 };
const GOV_REACH: Record<Gov, number> = { crown: 0, republic: 0, league: 1, synod: 0, directorate: 0.5, host: 0.5 };
/** Governments whose ruler stays until death. */
export const LIFELONG: Record<Gov, boolean> = { crown: true, republic: false, league: false, synod: true, directorate: false, host: true };

const RULER: Record<Trait, { stab: number; war: number; tech: number; money: number; peace: number }> = {
  visionary: { stab: 2, war: 0, tech: 0.4, money: 0, peace: 0 },
  cautious: { stab: 4, war: -0.4, tech: 0, money: 0.1, peace: 4 },
  charismatic: { stab: 9, war: 0, tech: 0, money: 0, peace: 4 },
  ruthless: { stab: -3, war: 0.7, tech: 0, money: 0.05, peace: -8 },
  scholar: { stab: 0, war: -0.2, tech: 0.7, money: 0, peace: 2 },
  reformer: { stab: 1, war: -0.1, tech: 0.2, money: 0, peace: 1 },
  traditionalist: { stab: 5, war: 0.1, tech: -0.3, money: 0, peace: -2 },
  strategist: { stab: 0, war: 0.5, tech: 0, money: 0, peace: -3 },
  merchant: { stab: 1, war: -0.3, tech: 0.1, money: 0.3, peace: 5 },
  mystic: { stab: 2, war: 0, tech: -0.1, money: 0, peace: 0 },
};

export type Sink = (e: Ev) => void;
const NOWHERE = -1;

export const makeWorld = (settings: Settings): World => {
  const seed = hashText(`${settings.seed}|${settings.stars}|${settings.civs}|${settings.temper}`);
  return { settings, seed, galaxy: makeGalaxy(seed, settings.stars, shapeOf(settings.seed)) };
};

export class Engine {
  readonly g: Galaxy;
  readonly n: number;
  private readonly seed: number;
  private readonly mood: { war: number; woe: number; open: number };
  private readonly used = new Set<string>();
  private lanes: number[][];
  private laneKey = -1;
  s!: State;

  constructor(
    readonly world: World,
    state: State | null = null,
    public sink: Sink | null = null,
  ) {
    this.g = world.galaxy;
    this.n = world.galaxy.stars.length;
    this.seed = world.seed;
    this.mood = TEMPER[world.settings.temper];
    this.lanes = world.galaxy.lanes;
    if (state) this.load(state);
    else this.genesis();
  }

  /** Continue from a recorded moment. The state is copied, never shared. */
  load(state: State): void {
    this.s = cloneState(state);
    this.used.clear();
    for (const n of this.s.name) if (n) this.used.add(n);
    for (const c of this.s.civs) this.used.add(c.root);
    for (const f of this.s.faiths) this.used.add(f.name);
    this.laneKey = -1;
    this.wire();
  }

  private wire(): void {
    if (this.laneKey === this.s.gates.length) return;
    this.laneKey = this.s.gates.length;
    if (!this.s.gates.length) {
      this.lanes = this.g.lanes;
      return;
    }
    this.lanes = this.g.lanes.map((l) => l.slice());
    for (const [a, b] of this.s.gates) {
      this.lanes[a]!.push(b);
      this.lanes[b]!.push(a);
    }
  }

  // ---------------------------------------------------------------- small helpers

  private roll(salt: number, a = 0, b = 0): number {
    return roll(this.seed, this.s.t, salt, a, b);
  }

  private emit(kind: EventKind, imp: number, sys: number, civs: number[], because: number[] = [], p: Ev['p'] = {}): number {
    const id = this.s.nextEvent++;
    if (this.sink) {
      const seen = new Set<number>();
      const why = because.filter((e) => e >= 0 && e !== id && !seen.has(e) && seen.add(e));
      this.sink({ id, t: this.s.t, kind, imp, sys, civs, forms: civs.map((c) => this.formOf(c)), because: why, p });
    }
    return id;
  }

  private formOf(c: number): string {
    const v = this.s.civs[c];
    return v ? v.gov + v.form : '';
  }

  private name(key: number, lang: number, kind: NameKind): string {
    return makeName(key, lang, kind, this.used);
  }

  civ(id: number): Civ {
    return this.s.civs[id]!;
  }

  holder(i: number): number {
    const o = this.s.occ[i]!;
    return o >= 0 ? o : this.s.owner[i]!;
  }

  private woe(c: Civ, e: number, w: number): void {
    if (e >= 0 && w >= c.woe.w) c.woe = { e, w };
  }
  private boon(c: Civ, e: number, w: number): void {
    if (e >= 0 && w >= c.boon.w) c.boon = { e, w };
  }
  private blame(m: Mark, least = 8): number[] {
    return m.w >= least ? [m.e] : [];
  }

  rel(a: number, b: number): Rel | undefined {
    return this.s.rels.get(relKey(a, b));
  }

  private mustRel(a: number, b: number): Rel {
    const k = relKey(a, b);
    let r = this.s.rels.get(k);
    if (!r) {
      r = { a: Math.min(a, b), b: Math.max(a, b), att: 5, grudge: 0, trade: 0, truce: 0, ally: -1, inc: NOWHERE, incAt: -999, treaty: NOWHERE, wars: 0, met: -1, near: 0 };
      this.s.rels.set(k, r);
    }
    return r;
  }

  atWar(a: number, b: number): War | undefined {
    return this.s.wars.find((w) => (w.sa.includes(a) && w.sb.includes(b)) || (w.sa.includes(b) && w.sb.includes(a)));
  }

  private warsOf(a: number): number {
    let n = 0;
    for (const w of this.s.wars) if (w.sa.includes(a) || w.sb.includes(a)) n++;
    return n;
  }

  /** Owned systems of one civilization, in index order. */
  systems(id: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.n; i++) if (this.s.owner[i] === id) out.push(i);
    return out;
  }

  private capacity(i: number, tech: number): number {
    return Math.max(0.4, this.g.stars[i]!.hab * (6 + 1.6 * tech) * (1 - this.s.ruin[i]!));
  }

  // ---------------------------------------------------------------- founding

  private genesis(): void {
    const n = this.n;
    const f = () => new Float64Array(n);
    this.s = {
      t: 0, nextEvent: 0,
      owner: new Int16Array(n).fill(-1), occ: new Int16Array(n).fill(-1), core: new Int16Array(n).fill(-1), faith: new Int16Array(n).fill(-1),
      pop: f(), dev: f(), unrest: f(), integ: f(), ruin: f(),
      hops: new Int16Array(n).fill(99), sick: new Int16Array(n), immune: new Int32Array(n), took: new Int32Array(n).fill(-1), dug: new Uint8Array(n),
      name: new Array<string>(n).fill(''), gates: [], civs: [], live: [], rels: new Map(), wars: [], faiths: [], works: [],
      plague: null, plagues: 0, blight: null, blightEnd: 0, blights: 0, concord: null, concords: 0, greatWar: NOWHERE, topTech: 1,
      era: { type: 'settling', civs: [], start: 0, n: 1 }, eraNext: 'settling', eraNextCivs: [], eraVotes: 0, eraCounts: { settling: 1 }, devPeak: 0,
    };
    this.emit('era', 0, NOWHERE, [], [], { type: 'settling', n: 1 });
    // Homeworlds: habitable, and as far from each other as the galaxy allows.
    const homes: number[] = [];
    const st = this.g.stars;
    for (let k = 0; k < this.world.settings.civs; k++) {
      let best = -1;
      let score = -1;
      for (let i = 0; i < n; i++) {
        if (homes.includes(i) || st[i]!.site) continue;
        let far = 60;
        for (const h of homes) far = Math.min(far, Math.sqrt(sq(st[h]!.x - st[i]!.x) + sq(st[h]!.z - st[i]!.z)));
        const v = far * (0.4 + st[i]!.hab) * (0.75 + 0.5 * roll(this.seed, 0, 900, i, k));
        if (v > score) {
          score = v;
          best = i;
        }
      }
      homes.push(best);
    }
    homes.forEach((h, k) => {
      const lang = (hash(this.seed, 77) + k * 5) % LANGUAGES.length;
      const c = this.found(h, [h], 'first', { lang, parent: -1, because: [], quiet: false });
      this.s.pop[h] = 5 + 3 * roll(this.seed, 0, 901, h);
      this.s.dev[h] = 42 + 14 * roll(this.seed, 0, 902, h);
      c.money = 20;
      c.fleet = 14;
    });
    this.measure();
    for (const id of this.s.live) this.civ(id).stab = 66;
  }

  private makeRuler(c: Civ, salt: number): Ruler {
    const k = hash(c.key, this.s.t, salt, 5);
    const trait = TRAITS[Math.floor(this.roll(D.Ruler, c.key, salt) * TRAITS.length)]!;
    // Rulers' names may repeat across centuries, as real ones do, but nobody is named exactly like a state.
    return { name: makeName(k, c.lang, 'person', new Set(this.s.civs.map((x) => x.root))), trait, born: this.s.t - TPY * (28 + Math.floor(this.roll(D.Ruler, c.key, salt + 50) * 24)), since: this.s.t };
  }

  private pickInk(near: number[], key: number): number {
    const s = this.s;
    let best = 0;
    let least = Infinity;
    for (let k = 0; k < INK_COUNT; k++) {
      let cost = roll(this.seed, key, 700, k) * 10;
      for (const c of s.civs) {
        if (c.ink !== k) continue;
        if (c.died < 0) cost += near.includes(c.id) ? 4000 : 1000;
        else cost += Math.max(0, 90 - (s.t - c.died) / TPY);
      }
      if (cost < least) {
        least = cost;
        best = k;
      }
    }
    return best;
  }

  private found(
    capital: number,
    sys: number[],
    origin: Origin,
    o: { lang: number; parent: number; because: number[]; quiet?: boolean; from?: Civ; restores?: Civ; gov?: Gov; imp?: number; p?: Ev['p'] },
  ): Civ {
    const s = this.s;
    const id = s.civs.length;
    const key = hash(this.seed, capital, s.t, 31);
    const near = new Set<number>();
    for (const i of sys) for (const j of this.lanes[i]!) if (s.owner[j]! >= 0) near.add(s.owner[j]!);
    if (o.from) near.add(o.from.id);
    const e = (k: number) => roll(this.seed, key, D.Ethos, k) * 2 - 1;
    const mixIn = (v: number, p: number | undefined) => (p === undefined ? v : clamp(p * 0.45 + v * 0.75, -1, 1));
    const pe = (o.restores ?? o.from)?.ethos;
    const ethos: Ethos = {
      war: mixIn(e(1), pe?.war), trade: mixIn(e(2), pe?.trade), zeal: mixIn(e(3), pe?.zeal), open: mixIn(e(4), pe?.open), learn: mixIn(e(5), pe?.learn),
    };
    if (!s.name[capital]) s.name[capital] = this.name(hash(this.seed, capital, 3), o.lang, 'world');
    const root = o.restores ? o.restores.root : origin === 'first' || origin === 'late' || origin === 'awakened' ? this.name(hash(this.seed, capital, 4), o.lang, 'people') : s.name[capital]!;
    const c: Civ = {
      id, key, root, form: hash(key, 8) % 3, gov: o.gov ?? this.pickGov(ethos, key), lang: o.lang,
      ink: o.restores && !s.civs.some((x) => x.died < 0 && x.ink === o.restores!.ink) ? o.restores.ink : this.pickInk([...near], key),
      born: s.t, died: -1, origin, parent: o.parent, bornEvent: NOWHERE, capital, ethos,
      ruler: { name: '', trait: 'visionary', born: 0, since: s.t },
      tech: o.from ? o.from.tech : 1, money: 25, fleet: 10, stab: 62, vigor: 1, weary: 0, fame: 10,
      faith: s.faith[capital]!, golden: 0, goldenEv: NOWHERE, woe: { e: NOWHERE, w: 0 }, boon: { e: NOWHERE, w: 0 }, rise: NOWHERE, allies: [],
      size: sys.length, dev: 0, pop: 0, unrest: 0, over: 0, power: 0, share: 0, peak: sys.length,
    };
    c.ruler = this.makeRuler(c, 1);
    s.civs.push(c);
    s.live.push(id);
    const kind: EventKind = origin === 'restored' ? 'restore' : origin === 'civil' ? 'civil' : origin === 'awakened' ? 'awaken' : origin === 'secession' ? 'secede' : 'arise';
    const others = o.parent >= 0 ? [id, o.parent] : [id];
    c.bornEvent = this.emit(kind, o.imp ?? 3, capital, others, o.because, { n: sys.length, ruler: c.ruler.name, late: origin === 'late' ? 1 : 0, ...(o.p ?? {}) });
    if (origin === 'successor') c.bornEvent = o.because[0] ?? c.bornEvent;
    for (const i of sys) {
      s.owner[i] = id;
      s.occ[i] = -1;
      s.took[i] = c.bornEvent;
      s.unrest[i] = Math.min(s.unrest[i]!, 22);
      if (!s.name[i]) s.name[i] = this.name(hash(this.seed, i, 3), o.lang, 'world');
      if (origin === 'restored' || origin === 'civil' || origin === 'secession' || origin === 'successor') {
        s.core[i] = id;
        s.integ[i] = 0.8;
      } else {
        s.core[i] = id;
        s.integ[i] = 1;
      }
    }
    this.boon(c, c.bornEvent, 20);
    this.emit('ruler', 0, capital, [id], [c.bornEvent], { name: c.ruler.name, trait: c.ruler.trait, how: 'founder' });
    return c;
  }

  private pickGov(e: Ethos, key: number): Gov {
    const w = [0.9 - e.open * 0.4, 0.8 + e.open * 0.8, 0.5 + e.trade, 0.35 + e.zeal, 0.45 + e.learn, 0.35 + e.war];
    let best = 0;
    let top = -9;
    w.forEach((v, i) => {
      const x = v + roll(this.seed, key, D.NewGov, i) * 1.1;
      if (x > top) {
        top = x;
        best = i;
      }
    });
    return GOVS[best]!;
  }

  private kill(c: Civ): void {
    const s = this.s;
    c.died = s.t;
    c.size = c.power = c.share = 0;
    s.live = s.live.filter((x) => x !== c.id);
    for (const w of s.wars) {
      w.sa = w.sa.filter((x) => x !== c.id);
      w.sb = w.sb.filter((x) => x !== c.id);
    }
    s.wars = s.wars.filter((w) => w.sa.length && w.sb.length && w.a !== c.id && w.b !== c.id);
    for (let i = 0; i < this.n; i++) if (s.occ[i] === c.id) s.occ[i] = -1;
    // Drop occupations that belonged to a war that just disappeared.
    this.clearOrphans();
    for (const id of s.live) this.civ(id).allies = this.civ(id).allies.filter((x) => x !== c.id);
    for (const k of [...s.rels.keys()]) {
      const r = s.rels.get(k)!;
      if (r.a === c.id || r.b === c.id) s.rels.delete(k);
    }
    if (s.concord) s.concord.members = s.concord.members.filter((x) => x !== c.id);
  }

  private clearOrphans(): void {
    const s = this.s;
    for (let i = 0; i < this.n; i++) if (s.occ[i]! >= 0 && !this.atWar(s.occ[i]!, s.owner[i]!)) s.occ[i] = -1;
  }

  // ---------------------------------------------------------------- one season

  step(acts: Act[] = []): void {
    const s = this.s;
    s.t++;
    this.wire();
    for (const a of acts) this.act(a);
    this.grow();
    this.measure();
    this.govern();
    if (s.wars.length) this.fight();
    if (s.blight) this.blightTick(s.blight);
    if (s.plague) this.plagueTick();
    switch (s.t % TPY) {
      case 0:
        this.hopsAll();
        this.expand();
        this.dig();
        break;
      case 1:
        this.diplomacy();
        break;
      case 2:
        this.inside();
        break;
      default:
        this.belief();
        this.omens();
        this.concordYear();
    }
    if (s.t % (TPY * 4) === 0) this.judgeEra();
    this.bury();
  }

  private bury(): void {
    const s = this.s;
    for (const id of s.live.slice()) {
      const c = this.civ(id);
      let any = false;
      for (let i = 0; i < this.n && !any; i++) any = s.owner[i] === id;
      if (!any) {
        this.emit('fall', 4, c.capital, [id], this.blame(c.woe, 1), { years: Math.round((s.t - c.born) / TPY) });
        this.kill(c);
      } else if (s.owner[c.capital] !== id) this.moveCapital(c);
    }
  }

  private moveCapital(c: Civ): void {
    let best = -1;
    let v = -1;
    for (let i = 0; i < this.n; i++)
      if (this.s.owner[i] === c.id) {
        const x = this.s.dev[i]! + this.s.pop[i]! * 2 + (this.s.occ[i]! < 0 ? 40 : 0) + (this.s.core[i] === c.id ? 30 : 0);
        if (x > v) {
          v = x;
          best = i;
        }
      }
    if (best >= 0) c.capital = best;
  }

  private grow(): void {
    const s = this.s;
    const st = this.g.stars;
    for (let i = 0; i < this.n; i++) {
      if (s.ruin[i]! > 0) s.ruin[i] = Math.max(0, s.ruin[i]! - 0.0022);
      const o = s.owner[i]!;
      if (o < 0) continue;
      const c = s.civs[o]!;
      if (c.origin === 'blight') continue;
      const cap = this.capacity(i, c.tech) * (this.workAt(i, 'ring') ? 2.2 : 1);
      const p = s.pop[i]!;
      s.pop[i] = Math.max(0.05, p + 0.0085 * p * (1 - p / cap));
      const over = Math.max(0, s.hops[i]! - this.reach(c));
      let want = 14 + 46 * st[i]!.rich + 5.5 * c.tech + (i === c.capital ? 26 : 0) + (c.golden > s.t ? 14 : 0) + (this.workAt(i, 'dyson') ? 70 : 0);
      want *= (1 - s.unrest[i]! / 170) * (1 - s.ruin[i]! * 0.7) * Math.min(1, 0.35 + p / (cap * 0.7 + 0.5));
      s.dev[i] = Math.max(1, s.dev[i]! + (want - s.dev[i]!) * 0.011);
      const foreign = s.core[i] !== o;
      const f = s.faith[i]!;
      const mismatch = f >= 0 && c.faith >= 0 && f !== c.faith ? 7 + 9 * (0.5 + c.ethos.zeal / 2) : 0;
      let u = 8 + (foreign ? 40 * (1 - s.integ[i]!) : 0) + 9 * Math.min(4, over) + mismatch + (58 - c.stab) * 0.62;
      if (s.occ[i]! >= 0) u += 18;
      if (s.sick[i]! > 0) u += 16;
      if (c.ruler.trait === 'ruthless') u -= 4;
      s.unrest[i] = clamp(s.unrest[i]! + (clamp(u, 0, 100) - s.unrest[i]!) * 0.03, 0, 100);
      if (s.integ[i]! < 1 && s.occ[i]! < 0) {
        if (s.unrest[i]! < 55) s.integ[i] = s.integ[i]! + (0.0021 + 0.0009 * c.ethos.open) * (foreign ? 1 : 2);
        if (s.integ[i]! >= 1) {
          s.integ[i] = 1;
          s.core[i] = o;
        }
      }
    }
  }

  private workAt(i: number, type: WorkType): boolean {
    for (const w of this.s.works) if (w.sys === i && w.type === type && w.done >= 0) return true;
    return false;
  }
  private hasWork(c: number, type: WorkType): boolean {
    for (const w of this.s.works) if (w.type === type && w.done >= 0 && this.s.owner[w.sys] === c) return true;
    return false;
  }

  reach(c: Civ): number {
    return 2.6 + 0.42 * c.tech + GOV_REACH[c.gov];
  }

  private measure(): void {
    const s = this.s;
    for (const id of s.live) {
      const c = s.civs[id]!;
      c.size = c.dev = c.pop = c.unrest = c.over = 0;
    }
    for (let i = 0; i < this.n; i++) {
      const o = s.owner[i]!;
      if (o < 0) continue;
      const c = s.civs[o]!;
      if (c.origin === 'blight') continue;
      c.size++;
      c.dev += s.dev[i]!;
      c.pop += s.pop[i]!;
      c.unrest += s.unrest[i]!;
      c.over += Math.max(0, Math.min(6, s.hops[i]! - this.reach(c)));
    }
    let total = 0;
    for (const id of s.live) {
      const c = s.civs[id]!;
      if (c.size) {
        c.unrest /= c.size;
        c.over /= c.size;
      }
      c.power = c.dev * 0.09 * (1 - c.unrest / 220) + c.pop * 0.25 + c.fleet * 0.45;
      total += c.power;
      c.peak = Math.max(c.peak, c.size);
    }
    if (s.blight) {
      const b = s.civs[s.blight.id]!;
      b.size = s.blight.size;
      b.power = s.blight.size * 3.5 + s.blight.force * 0.3;
      total += b.power;
      b.share = b.power / total;
    }
    for (const id of s.live) {
      const c = s.civs[id]!;
      c.share = total ? c.power / total : 0;
    }
  }

  private hopsAll(): void {
    const s = this.s;
    s.hops.fill(99);
    for (const id of s.live) {
      const c = this.civ(id);
      if (s.owner[c.capital] !== id) continue;
      const q = [c.capital];
      s.hops[c.capital] = 0;
      for (let k = 0; k < q.length; k++) {
        const i = q[k]!;
        for (const j of this.lanes[i]!)
          if (s.owner[j] === id && s.hops[j]! > s.hops[i]! + 1) {
            s.hops[j] = s.hops[i]! + 1;
            q.push(j);
          }
      }
    }
  }

  private govern(): void {
    const s = this.s;
    for (const id of s.live.slice()) {
      const c = this.civ(id);
      const r = RULER[c.ruler.trait];
      const wars = this.warsOf(id);
      const threat = wars ? 1 : c.weary > 10 ? 0.35 : 0.1;
      // Money
      let trade = 0;
      for (const o of s.live) if (o !== id) trade += this.rel(id, o)?.trade ?? 0;
      const income = (c.dev * 0.0105 * (1 - c.unrest / 150) + trade * 0.016) * (1 + r.money + (c.gov === 'league' ? 0.15 : 0));
      const cost = c.fleet * 0.03 + c.size * 0.085 * (1 + c.over * 0.6);
      c.money = clamp(c.money + income - cost, -60, 500);
      // Fleet
      const want = c.dev * 0.085 * (1 + 0.45 * c.ethos.war + threat * 0.9 + (c.gov === 'host' ? 0.25 : 0)) * (c.money < 0 ? 0.55 : 1);
      c.fleet = Math.max(2, c.fleet + (want - c.fleet) * (want > c.fleet ? 0.022 : 0.03));
      // Vigor: worn down by age, more quickly in large and comfortable states.
      const wear = 0.00088 + 0.000016 * Math.max(0, c.size - 6) + (c.golden > s.t ? 0.0004 : 0);
      c.vigor = clamp(c.vigor - wear + (c.ruler.trait === 'reformer' ? 0.0013 : 0) + (c.ruler.trait === 'visionary' ? 0.0004 : 0), 0, 1);
      c.weary = Math.max(0, c.weary - (wars ? 0 : 0.42));
      c.fame = Math.max(0, c.fame - 0.03);
      c.woe.w *= 0.9955;
      c.boon.w *= 0.9955;
      const cap = 9 + 1.7 * c.tech + GOV_CAP[c.gov];
      let t = 41 + 31 * c.vigor + r.stab + (c.golden > s.t ? 12 : 0) + Math.min(9, c.fame * 0.06);
      t -= c.weary * 0.36 + Math.max(0, c.size - cap) * 0.62 + (c.unrest - 14) * 0.3 + (c.money < 0 ? 12 : 0);
      c.stab = clamp(c.stab + (clamp(t, 0, 100) - c.stab) * 0.045, 0, 100);
      if (s.t % TPY === 0) {
        let best = c.tech;
        for (const o of s.live) if (o !== id && (this.rel(id, o)?.met ?? -1) >= 0) best = Math.max(best, this.civ(o).tech);
        const learn = 0.006 + 0.0028 * c.ethos.learn + 0.004 * r.tech + (c.gov === 'directorate' ? 0.003 : 0) + (c.golden > s.t ? 0.006 : 0) + (this.hasWork(id, 'archive') ? 0.003 : 0);
        c.tech += (Math.max(0.001, learn) * clamp(0.4 + c.stab / 100, 0.4, 1.2)) / (1 + 0.03 * c.tech) + (best - c.tech) * (0.008 + 0.004 * c.ethos.open);
        const lvl = Math.floor(c.tech);
        if (lvl > s.topTech) {
          s.topTech = lvl;
          const e = this.emit('first', 3, c.capital, [id], this.blame(c.boon), { level: lvl });
          this.boon(c, e, 26);
          c.fame += 12;
        }
      }
      this.throne(c);
    }
  }

  // ---------------------------------------------------------------- rulers

  private throne(c: Civ): void {
    const s = this.s;
    if (s.t % TPY !== c.key % TPY) return;
    const age = (s.t - c.ruler.born) / TPY;
    const p = age < 60 ? 0.006 : age < 75 ? 0.035 : age < 90 ? 0.1 : 0.3;
    const died = this.roll(D.Death, c.key) < p;
    const term = !LIFELONG[c.gov] && (s.t - c.ruler.since) / TPY >= 7 + 5 * roll(this.seed, c.ruler.since, D.Term, c.key);
    if (died || term) this.succeed(c, died ? 'death' : 'term', []);
  }

  private succeed(c: Civ, how: 'death' | 'term' | 'killed' | 'coup', because: number[]): void {
    const s = this.s;
    const old = c.ruler;
    c.ruler = this.makeRuler(c, 2);
    const e = this.emit('ruler', 1, c.capital, [c.id], because, { name: c.ruler.name, trait: c.ruler.trait, how, old: old.name, years: Math.round((s.t - old.since) / TPY) });
    if (how === 'term' || how === 'coup') return;
    // An heir is never certain. The weaker the state, the more claimants there are.
    const risk = (LIFELONG[c.gov] ? 0.5 : 0.18) * clamp((62 - c.stab) / 40, 0, 1.1) * this.mood.woe;
    if (c.size >= 5 && this.roll(D.Succession, c.key) < risk) {
      const x = this.emit('succession', 3, c.capital, [c.id], [e, ...because, ...this.blame(c.woe)], { old: old.name, name: c.ruler.name });
      this.woe(c, x, 40);
      c.stab -= 14;
      if (this.roll(D.Split, c.key) < 0.62) this.civilWar(c, x);
    }
  }

  private civilWar(c: Civ, why: number): void {
    const s = this.s;
    const own = this.systems(c.id).filter((i) => s.occ[i]! < 0);
    if (own.length < 5 || this.s.live.length > 26) return;
    // The rival is the strongest unhappy world far from the capital.
    let seat = -1;
    let v = -1;
    for (const i of own) {
      if (i === c.capital) continue;
      const x = s.dev[i]! * 0.5 + s.unrest[i]! + Math.min(9, s.hops[i]!) * 9;
      if (x > v) {
        v = x;
        seat = i;
      }
    }
    if (seat < 0) return;
    const part = this.nearer(own, seat, c.capital, 0.55);
    if (part.length < 2) return;
    const frac = part.length / own.length;
    const r = this.found(seat, part, 'civil', { lang: c.lang, parent: c.id, because: [why], from: c, gov: c.gov, imp: 4 });
    r.fleet = c.fleet * clamp(frac + 0.1, 0.2, 0.6);
    c.fleet -= r.fleet;
    r.vigor = 0.85;
    c.vigor = clamp(c.vigor + 0.22, 0, 1);
    r.money = Math.max(10, c.money * 0.3);
    this.woe(c, r.bornEvent, 50);
    this.measure();
    this.declare(r.id, c.id, 'throne', [r.bornEvent], true);
  }

  /** The part of `set` that is closer to `a` than to `b`, along lanes inside the set. */
  private nearer(set: number[], a: number, b: number, most: number): number[] {
    const inside = new Set(set);
    const mark = new Map<number, number>([[a, 0], [b, 1]]);
    const q = [a, b];
    for (let k = 0; k < q.length; k++)
      for (const j of this.lanes[q[k]!]!)
        if (inside.has(j) && !mark.has(j)) {
          mark.set(j, mark.get(q[k]!)!);
          q.push(j);
        }
    const out: number[] = [];
    for (const i of q) if (mark.get(i) === 0 && inside.has(i) && out.length < Math.max(1, Math.floor(set.length * most))) out.push(i);
    return out;
  }

  // ---------------------------------------------------------------- inside a state, once a year

  private inside(): void {
    const s = this.s;
    for (const id of s.live.slice()) {
      const c = this.civ(id);
      if (c.died >= 0) continue;
      const age = (s.t - c.born) / TPY;
      // Falling apart
      if (c.stab < 17 && c.size >= 5 && age > 12 && this.roll(D.Shatter, c.key) < 0.2 * this.mood.woe) {
        this.shatter(c);
        continue;
      }
      if (c.stab < 34 && age > 20 && this.roll(D.Revolt, c.key) < 0.05 + (34 - c.stab) * 0.004) {
        const old = c.gov;
        const from = this.formOf(id);
        const w = this.pickGov({ ...c.ethos, open: c.ethos.open + 0.4 }, hash(c.key, s.t));
        c.gov = w === old ? (LIFELONG[old] ? 'republic' : 'crown') : w;
        c.form = hash(c.key, s.t, 9) % 3;
        const e = this.emit('revolt', 3, c.capital, [id], this.blame(c.woe), { from, to: this.formOf(id) });
        this.succeed(c, 'coup', [e]);
        c.vigor = clamp(c.vigor + 0.48, 0, 1);
        c.stab += 20;
        c.weary *= 0.4;
        this.boon(c, e, 24);
      }
      this.secessions(c);
      // Good times
      if (c.golden && c.golden <= s.t) {
        this.emit('goldenEnd', 1, c.capital, [id], [c.goldenEv], {});
        c.golden = 0;
      }
      if (!c.golden && c.stab > 68 && c.money > 70 && c.weary < 12 && c.size >= 4 && age > 30 && this.roll(D.Golden, c.key) < 0.016) {
        c.golden = s.t + TPY * (24 + Math.floor(26 * this.roll(D.GoldenLen, c.key)));
        const e = this.emit('golden', 3, c.capital, [id], this.blame(c.boon), { ruler: c.ruler.name });
        c.goldenEv = e;
        this.boon(c, e, 30);
        c.fame += 25;
      }
      this.build(c);
      // A crash travels along trade.
      if (c.money > 130 && this.roll(D.Crash, c.key) < 0.006 * this.mood.woe) this.crash(c, []);
    }
  }

  private crash(c: Civ, because: number[], depth = 0): void {
    const e = this.emit('crash', depth ? 1 : 2, c.capital, [c.id], because, {});
    c.money = Math.min(c.money, -5) - 15;
    c.stab -= 9;
    this.woe(c, e, 28);
    if (depth < 2)
      for (const o of this.s.live.slice())
        if (o !== c.id && (this.rel(c.id, o)?.trade ?? 0) > 9 && this.civ(o).money > 40 && this.roll(D.Crash, c.key, o) < 0.4) this.crash(this.civ(o), [e], depth + 1);
  }

  private secessions(c: Civ): void {
    const s = this.s;
    if (s.live.length > 26 || c.size < 4) return;
    let seat = -1;
    let worst = 60;
    for (let i = 0; i < this.n; i++)
      if (s.owner[i] === c.id && i !== c.capital && s.occ[i]! < 0 && s.unrest[i]! > worst) {
        worst = s.unrest[i]!;
        seat = i;
      }
    if (seat < 0 || this.roll(D.Secede, c.key, seat) > (worst - 56) * 0.0042 * this.mood.woe) return;
    this.breakAway(c, seat, []);
  }

  private breakAway(c: Civ, seat: number, extra: number[]): void {
    const s = this.s;
    const part = [seat];
    const most = Math.max(2, Math.floor(c.size * 0.42));
    const kin = s.core[seat]!;
    for (let k = 0; k < part.length && part.length < most; k++)
      for (const j of this.lanes[part[k]!]!)
        if (part.length < most && s.owner[j] === c.id && j !== c.capital && s.occ[j]! < 0 && !part.includes(j) && (s.unrest[j]! > 44 || (kin !== c.id && s.core[j] === kin && s.unrest[j]! > 30))) part.push(j);
    const foreign = kin >= 0 && kin !== c.id;
    const why = [...extra, ...(foreign ? [s.took[seat]!] : []), ...this.blame(c.woe)];
    const old = foreign ? this.civ(kin) : null;
    if (old && old.died < 0 && old.origin !== 'blight') {
      // Kin across the border: they go home.
      const e = this.emit('defect', 3, seat, [kin, c.id], why, { n: part.length });
      for (const i of part) {
        s.owner[i] = kin;
        s.took[i] = e;
        s.unrest[i] = 20;
      }
      const r = this.mustRel(kin, c.id);
      r.att -= 25;
      r.grudge = Math.min(80, r.grudge + 15);
      r.inc = e;
      r.incAt = s.t;
      this.woe(c, e, 24);
      return;
    }
    if (part.length < 2 && s.pop[seat]! < 2.5) return;
    const back = old && old.origin !== 'blight' && !s.live.some((x) => this.civ(x).root === old.root);
    const r = this.found(seat, part, back ? 'restored' : 'secession', {
      lang: back ? old.lang : c.lang, parent: c.id, because: why, from: c, restores: back ? old : undefined,
      imp: part.length >= 4 || back ? 4 : 3, p: back ? { gap: Math.round((s.t - old.died) / TPY) } : {},
    });
    const frac = part.length / c.size;
    r.fleet = Math.max(6, c.fleet * frac * 0.8);
    c.fleet *= 1 - frac * 0.6;
    this.woe(c, r.bornEvent, 22 + part.length * 2);
    this.measure();
    if (c.stab > 24 && this.roll(D.War, r.key) < 0.72) this.declare(c.id, r.id, 'independence', [r.bornEvent], true);
    else this.mustRel(c.id, r.id).truce = s.t + TPY * 12;
  }

  private shatter(c: Civ): void {
    const s = this.s;
    const own = this.systems(c.id);
    const parts = clamp(2 + Math.floor(own.length / 6), 2, 6);
    const seats = [c.capital];
    while (seats.length < parts) {
      let best = -1;
      let v = -1;
      for (const i of own) {
        if (seats.includes(i)) continue;
        let far = 1e9;
        for (const k of seats) far = Math.min(far, sq(this.g.stars[k]!.x - this.g.stars[i]!.x) + sq(this.g.stars[k]!.z - this.g.stars[i]!.z));
        const x = Math.sqrt(far) * (20 + s.dev[i]!);
        if (x > v) {
          v = x;
          best = i;
        }
      }
      if (best < 0) break;
      seats.push(best);
    }
    const mark = new Map<number, number>();
    const q = seats.slice();
    seats.forEach((i, k) => mark.set(i, k));
    for (let k = 0; k < q.length; k++)
      for (const j of this.lanes[q[k]!]!)
        if (s.owner[j] === c.id && !mark.has(j)) {
          mark.set(j, mark.get(q[k]!)!);
          q.push(j);
        }
    const e = this.emit('shatter', 5, c.capital, [c.id], this.blame(c.woe, 1), { n: seats.length, years: Math.round((s.t - c.born) / TPY), size: own.length });
    const fleet = c.fleet;
    for (const w of s.wars.slice()) if (w.a === c.id || w.b === c.id) this.endWar(w, true);
    for (const i of own) {
      s.unrest[i] = 30;
      // Some worlds simply go silent.
      if (!seats.includes(i) && (!mark.has(i) || this.roll(D.Dark, i) < 0.16)) {
        s.owner[i] = -1;
        s.occ[i] = -1;
        s.ruin[i] = 0.75;
        s.pop[i] = 0.05;
        s.dev[i] = 1;
        mark.delete(i);
      } else {
        s.dev[i]! *= 0.72;
        s.pop[i]! *= 0.86;
      }
    }
    for (const w of s.works.slice()) if (own.includes(w.sys) && this.roll(D.Dark, w.sys, 7) < 0.35) this.loseWork(w.sys, [e]);
    for (let k = 1; k < seats.length; k++) {
      const part = own.filter((i) => mark.get(i) === k);
      if (!part.length) continue;
      const r = this.found(seats[k]!, part, 'successor', { lang: c.lang, parent: c.id, because: [e], from: c, imp: 1 });
      r.fleet = Math.max(5, (fleet * part.length) / own.length * 0.7);
      r.tech = Math.max(1, c.tech * 0.9);
      r.vigor = 0.8;
      this.boon(r, e, 20);
    }
    c.tech = Math.max(1, c.tech * 0.9);
    c.fleet *= 0.35;
    c.vigor = 0.55;
    c.stab = 45;
    c.weary = 0;
    c.money = 10;
    c.rise = NOWHERE;
    c.woe = { e, w: 45 };
    for (const o of s.live) {
      const x = this.rel(c.id, o);
      if (x) x.ally = -1;
      this.civ(o).allies = this.civ(o).allies.filter((v) => v !== c.id);
    }
    c.allies = [];
    // Every heir claims the whole inheritance, but not at once.
    const heirs = s.live.filter((x) => this.civ(x).parent === c.id && this.civ(x).born === s.t).concat(c.id);
    for (const a of heirs)
      for (const b of heirs)
        if (a < b) {
          const x = this.mustRel(a, b);
          x.att = -18;
          x.inc = e;
          x.incAt = s.t;
          x.truce = s.t + TPY * 6;
          x.met = s.t;
        }
    this.measure();
    this.hopsAll();
  }

  // ---------------------------------------------------------------- great works

  private build(c: Civ): void {
    const s = this.s;
    for (const w of s.works)
      if (w.done < 0 && s.owner[w.sys] === c.id) {
        const pay = Math.min(12, Math.max(1, c.money * 0.1));
        c.money -= pay;
        w.need -= pay + c.tech * 0.8;
        if (w.need <= 0) {
          w.done = s.t;
          const e = this.emit('work', 4, w.sys, [c.id], [w.ev, ...this.blame(c.boon)], { type: w.type, years: Math.round((s.t - w.start) / TPY) });
          w.ev = e;
          c.fame += 40;
          this.boon(c, e, 45);
          if (w.type === 'gate' && w.to >= 0) {
            s.gates.push([w.sys, w.to]);
            this.wire();
          }
        }
      }
    const mine = s.works.filter((w) => s.owner[w.sys] === c.id);
    if (mine.some((w) => w.done < 0) || mine.length >= 3 || c.tech < 2.6 || c.money < 150 || c.stab < 52 || c.size < 6) return;
    if (this.roll(D.Work, c.key) > 0.017) return;
    const type = WORKS[Math.floor(this.roll(D.WorkPick, c.key) * WORKS.length)]!;
    if (mine.some((w) => w.type === type)) return;
    const own = this.systems(c.id).filter((i) => s.occ[i]! < 0 && !s.works.some((w) => w.sys === i));
    if (!own.length) return;
    const st = this.g.stars;
    const rate = (i: number): number =>
      type === 'ring' ? st[i]!.hab : type === 'dyson' ? st[i]!.rich + (6 - st[i]!.cls) * 0.05 : type === 'citadel' ? s.hops[i]! * 0.2 + s.dev[i]! * 0.004 : s.dev[i]! * 0.01;
    own.sort((a, b) => rate(b) - rate(a) || a - b);
    const sys = own[0]!;
    let to = -1;
    if (type === 'gate') {
      let v = 0;
      for (const i of own) {
        const d = Math.sqrt(sq(st[i]!.x - st[sys]!.x) + sq(st[i]!.z - st[sys]!.z)) * (0.5 + s.dev[i]! * 0.01);
        if (d > v && !this.lanes[sys]!.includes(i) && i !== sys) {
          v = d;
          to = i;
        }
      }
      if (to < 0) return;
    }
    const ev = this.emit('workStart', 2, sys, [c.id], this.blame(c.boon), { type, ruler: c.ruler.name });
    s.works.push({ type, sys, to, civ: c.id, start: s.t, need: 330, done: -1, ev });
  }

  private loseWork(sys: number, because: number[]): void {
    const s = this.s;
    const w = s.works.find((x) => x.sys === sys);
    if (!w) return;
    s.works = s.works.filter((x) => x !== w);
    if (w.done >= 0) {
      if (w.type === 'gate') {
        s.gates = s.gates.filter(([a, b]) => !(a === w.sys && b === w.to));
        this.laneKey = -1;
        this.wire();
      }
      const o = s.owner[sys]!;
      this.emit('workLost', 3, sys, o >= 0 ? [o] : [], [...because, w.ev], { type: w.type, age: Math.round((s.t - w.done) / TPY) });
    }
  }

  // ---------------------------------------------------------------- settling

  private expand(): void {
    const s = this.s;
    const st = this.g.stars;
    for (const id of s.live) {
      const c = this.civ(id);
      if (c.money < 9 || c.stab < 32) continue;
      const wars = this.warsOf(id);
      const eager = 0.2 + 0.05 * c.ethos.open + (c.vigor - 0.5) * 0.14 + (c.golden > s.t ? 0.1 : 0) - (wars ? 0.12 : 0) - Math.max(0, c.size - (6 + 2.4 * c.tech)) * 0.012;
      if (this.roll(D.Colony, c.key) > eager) continue;
      let best = -1;
      let v = 0.18;
      const far = this.reach(c) + 1;
      for (let i = 0; i < this.n; i++) {
        if (s.owner[i] !== id || s.hops[i]! > far) continue;
        for (const j of this.lanes[i]!) {
          if (s.owner[j]! !== -1) continue;
          const x = st[j]!.hab * 0.7 + st[j]!.rich * 0.5 - s.ruin[j]! * 0.8 - s.hops[i]! * 0.07 + this.roll(D.ColonyPick, c.key, j) * 0.3;
          if (x > v) {
            v = x;
            best = j;
          }
        }
      }
      if (best < 0) continue;
      this.settle(c, best);
    }
  }

  private settle(c: Civ, i: number): void {
    const s = this.s;
    const again = !!s.name[i];
    if (!again) s.name[i] = this.name(hash(this.seed, i, 3), c.lang, 'world');
    c.money -= 9;
    s.owner[i] = c.id;
    s.occ[i] = -1;
    s.core[i] = c.id;
    s.integ[i] = 1;
    s.pop[i] = 0.35;
    s.dev[i] = 6;
    s.unrest[i] = 10;
    s.faith[i] = c.faith;
    const n = c.size + 1;
    const e = this.emit('spread', n === 2 ? 2 : again ? 1 : n % 10 === 0 ? 1 : 0, i, [c.id], n % 10 === 0 ? this.blame(c.boon, 20) : [], { n, again: again ? 1 : 0 });
    s.took[i] = e;
    c.size = n;
  }

  private dig(): void {
    const s = this.s;
    for (let i = 0; i < this.n; i++) {
      if (!this.g.stars[i]!.site || s.dug[i]) continue;
      const o = s.owner[i]!;
      if (o < 0 || this.civ(o).origin === 'blight') continue;
      if (this.roll(D.Dig, i) > 0.025) continue;
      s.dug[i] = 1;
      const c = this.civ(o);
      const u = this.roll(D.DigWhat, i);
      const what = u < 0.34 ? 'codex' : u < 0.58 ? 'map' : u < 0.8 ? 'arsenal' : 'sleepers';
      const e = this.emit('dig', 3, i, [o], [s.took[i]!], { what });
      c.fame += 15;
      if (what === 'codex') c.tech += 0.55;
      else if (what === 'map') {
        c.money += 90;
        c.tech += 0.2;
      } else if (what === 'arsenal') c.fleet *= 1.5;
      if (what === 'sleepers' && s.live.length < 26) this.awaken(i, [e]);
      else this.boon(c, e, 32);
    }
  }

  private awaken(i: number, because: number[]): void {
    const s = this.s;
    const o = s.owner[i]!;
    const part = [i, ...this.lanes[i]!.filter((j) => (s.owner[j] === o || s.owner[j] === -1) && (o < 0 || j !== this.civ(o).capital)).slice(0, 3)];
    const lang = hash(this.seed, i, 41) % LANGUAGES.length;
    const c = this.found(i, part, 'awakened', { lang, parent: -1, because, imp: 5, gov: 'directorate' });
    s.dug[i] = 1;
    c.tech = Math.max(6, s.topTech + 2.5);
    c.fleet = 90;
    c.money = 300;
    c.vigor = 0.7;
    c.ethos.war = 0.5 * c.ethos.war + 0.35;
    for (const j of part) {
      s.pop[j] = Math.max(s.pop[j]!, 3);
      s.dev[j] = 80;
      s.ruin[j] = 0;
    }
    if (o >= 0) this.woe(this.civ(o), c.bornEvent, 40);
    this.measure();
  }

  // ---------------------------------------------------------------- between states, once a year

  private diplomacy(): void {
    const s = this.s;
    const live = s.live.slice();
    for (const r of s.rels.values()) r.near = 0;
    for (let i = 0; i < this.n; i++) {
      const a = s.owner[i]!;
      if (a >= 0) {
        if (this.civ(a).origin === 'blight') continue;
        for (const j of this.lanes[i]!) {
          const b = s.owner[j]!;
          if (j > i && b >= 0 && b !== a && this.civ(b).origin !== 'blight') this.mustRel(a, b).near++;
        }
      } else {
        // Two peoples prospecting the same empty star have met.
        const seen: number[] = [];
        for (const j of this.lanes[i]!) {
          const b = s.owner[j]!;
          if (b >= 0 && this.civ(b).origin !== 'blight' && !seen.includes(b)) seen.push(b);
        }
        for (let x = 0; x < seen.length; x++)
          for (let y = x + 1; y < seen.length; y++) this.meet(this.mustRel(seen[x]!, seen[y]!), i);
      }
    }
    const top = this.top();
    for (let x = 0; x < live.length; x++)
      for (let y = x + 1; y < live.length; y++) {
        const a = this.civ(live[x]!);
        const b = this.civ(live[y]!);
        if (a.died >= 0 || b.died >= 0) continue;
        const r = this.rel(a.id, b.id);
        if (!r) {
          // Word travels: sooner or later everyone has heard of everyone.
          if (s.t > TPY * 90) this.mustRel(a.id, b.id).met = s.t;
          continue;
        }
        if (r.near) this.meet(r, this.borderStar(a.id, b.id));
        if (r.met < 0) continue;
        this.attitude(a, b, r, top);
        this.pact(a, b, r, top);
        if (!this.atWar(a.id, b.id)) {
          this.incident(a, b, r);
          this.mayFight(a, b, r);
        }
      }
    this.hegemony(top);
    this.unions();
  }

  private meet(r: Rel, sys: number): void {
    if (r.met >= 0) return;
    r.met = this.s.t;
    if (this.civ(r.a).died >= 0 || this.civ(r.b).died >= 0) return;
    this.emit('contact', 1, sys, [r.a, r.b], [], {});
  }

  private borderStar(a: number, b: number): number {
    const s = this.s;
    let best = -1;
    let v = -1;
    for (let i = 0; i < this.n; i++)
      if (s.owner[i] === b)
        for (const j of this.lanes[i]!)
          if (s.owner[j] === a) {
            const x = this.g.stars[i]!.rich + s.dev[i]! * 0.01;
            if (x > v) {
              v = x;
              best = i;
            }
          }
    return best;
  }

  private top(): Civ | null {
    let t: Civ | null = null;
    for (const id of this.s.live) if (!t || this.civ(id).share > t.share) t = this.civ(id);
    return t;
  }

  private attitude(a: Civ, b: Civ, r: Rel, top: Civ | null): void {
    const s = this.s;
    let t = 9 + this.mood.open + 9 * (a.ethos.open + b.ethos.open) + RULER[a.ruler.trait].peace + RULER[b.ruler.trait].peace;
    t += r.near ? -(5 + 2.4 * Math.min(7, r.near)) : 5;
    if (a.faith >= 0 && b.faith >= 0) t += a.faith === b.faith ? 12 : -(4 + 7 * Math.max(0, a.ethos.zeal + b.ethos.zeal));
    t += r.trade * 0.7;
    if (top && top !== a && top !== b && top.share > 0.27) t += (top.share - 0.27) * 170;
    if (top && (top === a || top === b) && top.share > 0.24) t -= (top.share - 0.24) * 190;
    if (r.ally >= 0) t += 20;
    if (s.concord && s.concord.members.includes(a.id) && s.concord.members.includes(b.id)) t += 11;
    if (s.blight && s.blight.size > 4) t += 26;
    t -= Math.abs(a.ethos.war - b.ethos.war) * 5 + Math.abs(a.ethos.trade - b.ethos.trade) * 4;
    t -= r.grudge;
    r.att = clamp(r.att + (t - r.att) * 0.13 + (this.roll(D.Drift, a.key, b.key) - 0.5) * 7, -100, 100);
    r.grudge = Math.max(0, r.grudge * 0.984 - 0.12);
    const war = this.atWar(a.id, b.id);
    const want = war || r.att < 0 ? 0 : (r.att * 0.2 + 5 * (a.ethos.trade + b.ethos.trade)) * (r.near ? 1.15 : 0.7);
    r.trade = clamp(r.trade + (clamp(want, 0, 24) - r.trade) * 0.1, 0, 24);
  }

  private pact(a: Civ, b: Civ, r: Rel, top: Civ | null): void {
    const s = this.s;
    if (r.ally >= 0) {
      if (r.att < 2 && this.roll(D.Unally, a.key, b.key) < 0.3) {
        const e = this.emit('unally', 2, -1, [a.id, b.id], [r.inc >= 0 && s.t - r.incAt < TPY * 15 ? r.inc : r.ally], { years: Math.round((s.t - r.truce) / TPY) });
        r.ally = -1;
        r.inc = e;
        r.incAt = s.t;
        a.allies = a.allies.filter((x) => x !== b.id);
        b.allies = b.allies.filter((x) => x !== a.id);
      }
      return;
    }
    if (a.allies.length >= 3 || b.allies.length >= 3 || this.atWar(a.id, b.id)) return;
    // Shared fear is the best glue.
    let foe: Civ | null = null;
    if (top && top !== a && top !== b && top.share > 0.24 && (this.rel(a.id, top.id)?.att ?? 0) < 0 && (this.rel(b.id, top.id)?.att ?? 0) < 0) foe = top;
    if (!foe)
      for (const o of s.live) if (o !== a.id && o !== b.id && (this.rel(a.id, o)?.att ?? 0) < -25 && (this.rel(b.id, o)?.att ?? 0) < -25) foe = this.civ(o);
    const p = r.att > 26 ? 0.03 + (foe ? 0.09 : 0) : foe && r.att > 8 ? 0.05 : 0;
    if (this.roll(D.Ally, a.key, b.key) > p) return;
    const why = foe ? [foe === top && top.rise >= 0 ? top.rise : this.rel(a.id, foe.id)?.inc ?? -1] : [];
    r.ally = this.emit('ally', 2, -1, foe ? [a.id, b.id, foe.id] : [a.id, b.id], why, { foe: foe ? 1 : 0 });
    r.truce = s.t;
    a.allies.push(b.id);
    b.allies.push(a.id);
  }

  private incident(a: Civ, b: Civ, r: Rel): void {
    const s = this.s;
    if (r.ally >= 0 || (!r.near && r.att > -20)) return;
    const p = (0.008 + (r.att < -8 ? 0.022 : 0) + (r.near > 3 ? 0.008 : 0)) * this.mood.war;
    if (this.roll(D.Incident, a.key, b.key) > p) return;
    const u = this.roll(D.IncidentKind, a.key, b.key);
    const flip = this.roll(D.IncidentKind, b.key, a.key) < 0.5;
    const x = flip ? b : a;
    const y = flip ? a : b;
    const what = u < 0.2 ? 'spies' : u < 0.4 ? 'clash' : u < 0.55 ? 'traders' : u < 0.7 ? 'sabotage' : u < 0.82 ? 'insult' : u < 0.93 ? 'refugees' : 'murder';
    const edge = this.borderStar(x.id, y.id);
    const sys = what === 'murder' || what === 'insult' || edge < 0 ? y.capital : edge;
    const e = this.emit('incident', what === 'murder' ? 3 : 2, sys, [x.id, y.id], [r.treaty >= 0 && r.grudge > 15 ? r.treaty : r.inc], { what, ruler: y.ruler.name });
    r.att -= what === 'murder' ? 45 : 17;
    r.grudge = Math.min(85, r.grudge + (what === 'murder' ? 28 : 6));
    r.inc = e;
    r.incAt = s.t;
    if (what === 'spies') x.tech += (Math.max(x.tech, y.tech) - x.tech) * 0.25;
    if (what === 'sabotage' && sys >= 0) s.dev[sys]! *= 0.8;
    if (what === 'murder') {
      this.woe(y, e, 34);
      this.succeed(y, 'killed', [e]);
    }
  }

  private mayFight(a: Civ, b: Civ, r: Rel): void {
    const s = this.s;
    if (!r.near || r.ally >= 0 || r.truce > s.t) return;
    for (const [x, y] of [[a, b], [b, a]] as const) {
      let help = 0;
      for (const o of y.allies) if (this.civ(o).died < 0) help += this.civ(o).power * 0.4;
      const ratio = x.power / (y.power + help + 0.01);
      const hostile = clamp((-r.att - 10) / 55, 0, 1.3);
      const greed = Math.max(0, ratio - 1.3) * 0.05 * Math.max(0, 0.35 + x.ethos.war);
      let p = this.mood.war * (0.078 * hostile * (1 + 0.5 * x.ethos.war + RULER[x.ruler.trait].war * 0.6) + greed) * clamp(ratio - 0.55, 0, 1.4);
      p *= (x.stab > 34 ? 1 : 0.3) * clamp(1 - x.weary / 45, 0, 1) * (this.warsOf(x.id) ? 0.25 : 1);
      if (s.concord?.members.includes(x.id) && s.concord.members.includes(y.id)) p *= 0.35;
      if (s.blight && s.blight.size > 5) p *= 0.12;
      if (this.roll(D.War, x.key, y.key) >= p) continue;
      const g = this.grounds(x, y, r);
      // Recent fortune on one side, or misfortune on the other, is part of why it happens now.
      this.declare(x.id, y.id, g.why, [...g.because, ...this.blame(x.boon, 36), ...(y.stab < 50 ? this.blame(y.woe, 30) : [])], false, g.sys);
      return;
    }
  }

  private grounds(x: Civ, y: Civ, r: Rel): { why: Grounds; because: number[]; sys: number } {
    const s = this.s;
    let lost = -1;
    for (let i = 0; i < this.n; i++) if (s.owner[i] === y.id && s.core[i] === x.id && (lost < 0 || s.dev[i]! > s.dev[lost]!)) lost = i;
    const edge = this.borderStar(x.id, y.id);
    if (lost >= 0) return { why: 'reclaim', because: [s.took[lost]!], sys: lost };
    if (s.t - r.incAt < TPY * 8) return { why: 'incident', because: [r.inc], sys: edge };
    if (y.share > 0.3 && y.rise >= 0) return { why: 'hegemon', because: [y.rise], sys: edge };
    if (x.faith >= 0 && y.faith >= 0 && x.faith !== y.faith && x.ethos.zeal > 0.2) return { why: 'faith', because: [s.faiths[y.faith]!.ev], sys: edge };
    if (r.grudge > 18 && r.treaty >= 0) return { why: 'revenge', because: [r.treaty], sys: edge };
    if (edge >= 0 && this.g.stars[edge]!.rich > 0.62) return { why: 'riches', because: [], sys: edge };
    return { why: 'border', because: [s.took[edge] ?? -1], sys: edge };
  }

  private declare(a: number, b: number, why: Grounds, because: number[], civil: boolean, sys = -1): War | null {
    const s = this.s;
    if (this.atWar(a, b)) return null;
    const r = this.mustRel(a, b);
    r.met = r.met < 0 ? s.t : r.met;
    r.wars++;
    r.att = Math.min(r.att, -55);
    if (r.ally >= 0) {
      r.ally = -1;
      this.civ(a).allies = this.civ(a).allies.filter((x) => x !== b);
      this.civ(b).allies = this.civ(b).allies.filter((x) => x !== a);
    }
    const A = this.civ(a);
    const B = this.civ(b);
    const w: War = { key: hash(A.key, B.key, s.t), a, b, sa: [a], sb: [b], start: s.t, ev: -1, grounds: why, n: r.wars, score: 0, fights: 0, idle: 0, dead: 0, great: false };
    const join: [number, number][] = [];
    if (!civil) {
      for (const o of B.allies) if (this.canJoin(o, a, b) && this.roll(D.Join, w.key, o) < 0.75) join.push([o, 1]);
      for (const o of A.allies) if (this.canJoin(o, b, a) && !join.some((j) => j[0] === o) && this.roll(D.Join, w.key, o) < 0.4) join.push([o, 0]);
      if (why === 'hegemon' || B.share > 0.33)
        for (const o of s.live)
          if (o !== a && o !== b && !join.some((j) => j[0] === o) && this.canJoin(o, b, a) && (this.rel(o, b)?.att ?? 0) < -8 && this.roll(D.Coalition, w.key, o) < 0.5) join.push([o, 0]);
    }
    for (const [o, side] of join) (side ? w.sb : w.sa).push(o);
    // A war is great when half the galaxy is in it and neither side is a walkover.
    const sum = (side: number[]) => side.reduce((v, o) => v + this.civ(o).share, 0);
    w.great = sum(w.sa) + sum(w.sb) > 0.5 && Math.min(sum(w.sa), sum(w.sb)) > 0.15;
    w.ev = this.emit('war', w.great ? 5 : civil ? 2 : 3, sys, [a, b], because, {
      why, n: w.n, great: w.great ? 1 : 0, na: w.sa.length, nb: w.sb.length, ratio: Math.round((A.fleet / Math.max(1, B.fleet)) * 10) / 10, helpA: w.sa.slice(1).join(','), helpB: w.sb.slice(1).join(','),
    });
    s.wars.push(w);
    if (s.concord && s.concord.members.includes(a) && s.concord.members.includes(b)) s.concord.trust -= w.great ? 45 : 12;
    return w;
  }

  private canJoin(o: number, foe: number, friend: number): boolean {
    const c = this.civ(o);
    return c.died < 0 && !this.atWar(o, foe) && !this.atWar(o, friend) && !c.allies.includes(foe) && c.weary < 40 && c.stab > 25;
  }

  private hegemony(top: Civ | null): void {
    const s = this.s;
    if (!top) return;
    if (top.rise < 0 && top.share > 0.36 && s.live.length > 2) {
      top.rise = this.emit('hegemon', 4, top.capital, [top.id], this.blame(top.boon, 4), { share: Math.round(top.share * 100), n: top.size });
      top.fame += 20;
    }
    for (const id of s.live) if (this.civ(id).rise >= 0 && this.civ(id).share < 0.24) this.civ(id).rise = NOWHERE;
  }

  private unions(): void {
    const s = this.s;
    for (const r of s.rels.values()) {
      if (r.ally < 0 || r.att < 48 || !r.near || s.t - s.civs[r.a]!.born < TPY * 40) continue;
      const a = this.civ(r.a);
      const b = this.civ(r.b);
      const [big, small] = a.power > b.power ? [a, b] : [b, a];
      if (small.size > 6 || small.power > big.power * 0.45 || big.share > 0.3 || this.warsOf(small.id) || this.roll(D.Union, a.key, b.key) > 0.02) continue;
      const e = this.emit('union', 3, small.capital, [big.id, small.id], [r.ally], { n: small.size });
      for (const i of this.systems(small.id)) {
        s.owner[i] = big.id;
        s.occ[i] = -1;
        s.took[i] = e;
        s.integ[i] = 0.7;
      }
      big.fleet += small.fleet * 0.8;
      big.vigor = clamp(big.vigor + 0.12, 0, 1);
      this.boon(big, e, 22);
      this.kill(small);
      return;
    }
  }

  // ---------------------------------------------------------------- war

  private strength(c: Civ): number {
    const wars = Math.max(1, this.warsOf(c.id));
    let m = (0.65 + 0.35 * c.vigor) * (1 + 0.1 * c.tech) * (0.7 + c.stab * 0.004);
    if (c.ruler.trait === 'strategist') m *= 1.22;
    if (c.gov === 'host') m *= 1.08;
    return (c.fleet * m) / wars;
  }

  private sideStrength(side: number[]): number {
    let v = 0;
    side.forEach((id, k) => (v += this.strength(this.civ(id)) * (k ? 0.55 : 1)));
    return v;
  }

  private fight(): void {
    const s = this.s;
    for (const w of s.wars.slice()) {
      if (!s.wars.includes(w)) continue;
      const fronts: [number, number, number][] = [];
      for (let i = 0; i < this.n; i++) {
        const h = this.holder(i);
        if (h < 0) continue;
        const side = w.sa.includes(h) ? 0 : w.sb.includes(h) ? 1 : -1;
        if (side < 0) continue;
        for (const j of this.lanes[i]!) {
          const k = this.holder(j);
          if (k >= 0 && (side ? w.sa : w.sb).includes(k)) fronts.push([i, j, side]);
        }
      }
      const SA = this.sideStrength(w.sa);
      const SB = this.sideStrength(w.sb);
      if (!fronts.length) w.idle++;
      else if (this.roll(D.Fight, w.key) < 0.5) {
        const attacker = this.roll(D.Side, w.key) < SA / (SA + SB + 0.001) ? 0 : 1;
        const mine = fronts.filter((f) => f[2] === attacker);
        // Take back your own first, then whatever is nearest.
        let pick: [number, number, number] | null = null;
        let v = -1;
        mine.forEach((f, k) => {
          const back = s.occ[f[1]]! >= 0 && (attacker ? w.sb : w.sa).includes(s.owner[f[1]]!) ? 0.5 : 0;
          const x = this.roll(D.Front, w.key, k * 1000 + f[1]) + back + (s.core[f[1]] === this.holder(f[0]) ? 0.3 : 0);
          if (x > v) {
            v = x;
            pick = f;
          }
        });
        if (pick) this.battle(w, pick, attacker ? SB : SA, attacker ? SA : SB);
      }
      for (const [side, lead] of [[w.sa, w.a], [w.sb, w.b]] as const) for (const id of side) this.civ(id).weary += id === lead ? 0.3 : 0.16;
      this.judgeWar(w);
    }
  }

  private battle(w: War, [from, to]: [number, number, number], S: number, T: number): void {
    const s = this.s;
    const x = this.civ(this.holder(from));
    const y = this.civ(this.holder(to));
    const owner = s.owner[to]!;
    const home = this.civ(owner);
    const capital = home.capital === to;
    const far = Math.min(12, s.hops[from] === 99 ? 4 : s.hops[from]!);
    const atk = (S * (0.62 + 0.76 * this.roll(D.Atk, w.key))) / (1 + 0.035 * far);
    let def = T * (0.62 + 0.76 * this.roll(D.Def, w.key)) * (1 + s.dev[to]! * 0.002);
    if (capital && s.occ[to]! < 0) def *= 1.25;
    if (s.works.some((k) => k.type === 'citadel' && k.done >= 0 && s.owner[k.sys] === y.id && (k.sys === to || this.lanes[k.sys]!.includes(to)))) def *= 1.4;
    w.fights++;
    const won = atk > def;
    const [win, lose] = won ? [x, y] : [y, x];
    lose.fleet *= 0.945;
    win.fleet *= 0.975;
    lose.weary += 0.9;
    if (!won) return;
    const dead = s.pop[to]! * (0.03 + 0.05 * this.roll(D.Loss, w.key));
    s.pop[to]! -= dead;
    s.dev[to]! *= 0.88;
    w.dead += dead;
    const freed = this.sideOf(w, x.id) === this.sideOf(w, owner);
    s.occ[to] = freed ? -1 : x.id;
    const e = this.emit(capital && !freed ? 'capital' : 'take', capital && !freed ? 3 : 1, to, [x.id, freed ? y.id : owner], [w.ev], { freed: freed ? 1 : 0 });
    if (capital && !freed) {
      home.weary += 9;
      home.stab -= 8;
      this.woe(home, e, 38);
      if (s.works.some((k) => k.sys === to) && this.roll(D.Dark, to, 3) < 0.3) this.loseWork(to, [e]);
    }
  }

  private sideOf(w: War, id: number): number {
    return w.sa.includes(id) ? 0 : w.sb.includes(id) ? 1 : -1;
  }

  private held(w: War): { a: number; b: number } {
    // Share of each leader's worlds in enemy hands.
    const s = this.s;
    let da = 0.001;
    let db = 0.001;
    let la = 0;
    let lb = 0;
    for (let i = 0; i < this.n; i++) {
      const o = s.owner[i]!;
      if (o < 0) continue;
      const side = this.sideOf(w, o);
      if (side < 0) continue;
      const v = s.dev[i]! + 5;
      const gone = s.occ[i]! >= 0 && this.sideOf(w, s.occ[i]!) === 1 - side;
      if (side === 0) {
        da += v;
        if (gone) la += v;
      } else {
        db += v;
        if (gone) lb += v;
      }
    }
    return { a: la / da, b: lb / db };
  }

  private judgeWar(w: War): void {
    const s = this.s;
    const A = this.civ(w.a);
    const B = this.civ(w.b);
    if (A.died >= 0 || B.died >= 0) {
      this.endWar(w, true);
      return;
    }
    const h = this.held(w);
    w.score = h.b - h.a;
    const age = (s.t - w.start) / TPY;
    if (age < 1.5) return;
    const tired = Math.max(A.weary + (w.score < 0 ? 12 : 0), B.weary + (w.score > 0 ? 12 : 0));
    const limit = 46 + 26 * roll(this.seed, w.start, D.Peace, w.key);
    const decided = Math.abs(w.score) > (w.grounds === 'throne' ? 0.72 : 0.5);
    if (tired > limit || decided || w.idle > TPY * 5 || age > 32 || (s.blight && s.blight.size > 8 && this.roll(D.Peace, w.key) < 0.1)) this.endWar(w, false);
  }

  /** Close a war and draw the new borders. `quiet` when a state vanished and there is nobody to sign. */
  private endWar(w: War, quiet: boolean): void {
    const s = this.s;
    s.wars = s.wars.filter((x) => x !== w);
    const A = this.civ(w.a);
    const B = this.civ(w.b);
    const back = () => {
      for (let i = 0; i < this.n; i++)
        if (s.occ[i]! >= 0) {
          const o = this.sideOf(w, s.owner[i]!);
          const h = this.sideOf(w, s.occ[i]!);
          if (o >= 0 && h >= 0 && o !== h) s.occ[i] = -1;
        }
    };
    if (quiet) {
      back();
      return;
    }
    const v = w.score;
    const won = Math.abs(v) > 0.09 ? (v > 0 ? 0 : 1) : -1;
    const years = Math.max(1, Math.round((s.t - w.start) / TPY));
    const lead = won === 1 ? B : A;
    const other = won === 1 ? A : B;
    const taken: number[] = [];
    let swallowed = false;
    if (won >= 0) {
      const losers = won === 0 ? w.sb : w.sa;
      const gains: number[] = [];
      for (let i = 0; i < this.n; i++) if (s.occ[i]! >= 0 && losers.includes(s.owner[i]!) && this.sideOf(w, s.occ[i]!) === won) gains.push(i);
      const claim = (i: number) => (s.core[i] === s.occ[i] ? 60 : 0) + (i === this.civ(s.owner[i]!).capital ? -50 : 0) + this.lanes[i]!.filter((j) => s.owner[j] === s.occ[i]).length * 14 + this.g.stars[i]!.rich * 10;
      gains.sort((a, b) => claim(b) - claim(a) || a - b);
      const total = Math.abs(v) > 0.72 && (other.size <= 9 || w.grounds === 'throne' || w.grounds === 'independence') && s.occ[other.capital]! >= 0;
      const keep = total ? gains.length : Math.ceil(gains.length * clamp(Math.abs(v) * 1.05 + 0.12, 0, 0.85));
      taken.push(...gains.slice(0, keep));
      swallowed = total;
    }
    const big = w.great ? 5 : 3;
    let e: number;
    if (swallowed) {
      const same = w.grounds === 'throne' || (w.grounds === 'independence' && lead === A);
      e = this.emit(same ? 'reunify' : 'annex', Math.max(4, big - 1), other.capital, [lead.id, other.id], [w.ev], { years, n: other.size, life: Math.round((s.t - other.born) / TPY), dead: Math.round(w.dead * 10) / 10 });
    } else {
      e = this.emit('peace', taken.length >= 4 || w.great ? Math.max(3, big - 1) : 2, taken[0] ?? -1, won < 0 ? [w.a, w.b] : [lead.id, other.id], [w.ev], {
        won: won < 0 ? 0 : 1, n: taken.length, years, dead: Math.round(w.dead * 10) / 10, why: w.grounds, great: w.great ? 1 : 0, start: w.start,
      });
    }
    for (const i of taken) {
      const to = s.occ[i]!;
      if (s.owner[i] === lead.id) continue;
      s.owner[i] = to;
      s.occ[i] = -1;
      s.took[i] = e;
      s.integ[i] = s.core[i] === to ? 0.9 : 0;
      s.unrest[i] = clamp(s.unrest[i]! + 14, 0, 100);
    }
    back();
    if (swallowed) {
      const rest = this.systems(other.id);
      for (const i of rest) {
        s.owner[i] = lead.id;
        s.occ[i] = -1;
        s.took[i] = e;
        s.integ[i] = s.core[i] === lead.id ? 0.9 : 0;
      }
      lead.fleet += other.fleet * 0.3;
      this.kill(other);
    }
    if (won >= 0) {
      lead.fame += 10 + taken.length * 2;
      lead.vigor = clamp(lead.vigor + 0.05, 0, 1);
      this.boon(lead, e, 16 + taken.length * 2.5);
      if (other.died < 0) {
        other.stab -= 6 + taken.length;
        this.woe(other, e, 18 + taken.length * 3);
        // Defeat concentrates the mind.
        if (taken.length < other.size) other.vigor = clamp(other.vigor + 0.1, 0, 1);
        if (s.owner[other.capital] !== other.id) this.moveCapital(other);
      }
    }
    for (const a of w.sa)
      for (const b of w.sb) {
        if (this.civ(a).died >= 0 || this.civ(b).died >= 0) continue;
        const r = this.mustRel(a, b);
        r.treaty = e;
        r.truce = s.t + TPY * (9 + Math.floor(12 * this.roll(D.Peace, a, b)));
        r.grudge = Math.min(85, r.grudge + (a === w.a && b === w.b ? 12 + taken.length * 3 : 7));
        r.att = Math.max(r.att, -40);
      }
    for (const id of [...w.sa, ...w.sb]) {
      const c = this.s.civs[id]!;
      if (c.died < 0) c.weary *= 0.8;
    }
    if (w.great) s.greatWar = e;
    this.clearOrphans();
    this.measure();
  }

  // ---------------------------------------------------------------- belief, sickness, omens

  private belief(): void {
    const s = this.s;
    const count = new Map<number, number>();
    for (let i = 0; i < this.n; i++) if (s.owner[i]! >= 0 && s.faith[i]! >= 0) count.set(s.faith[i]!, (count.get(s.faith[i]!) ?? 0) + 1);
    if (count.size < 5 && s.t > TPY * 25) {
      // Prophets are heard where people suffer.
      let best = -1;
      let v = 26;
      for (let i = 0; i < this.n; i++) {
        const o = s.owner[i]!;
        if (o < 0 || this.civ(o).origin === 'blight' || s.pop[i]! < 1) continue;
        const x = s.unrest[i]! + (s.sick[i]! > 0 ? 25 : 0) + s.ruin[i]! * 30 + (s.faith[i]! < 0 ? 12 : 0) + this.roll(D.Prophet, i) * 40;
        if (x > v) {
          v = x;
          best = i;
        }
      }
      if (best >= 0 && this.roll(D.Prophet, 9999) < (count.size < 2 ? 0.03 : 0.007)) this.faithBorn(best, -1, this.blame(this.civ(s.owner[best]!).woe));
    }
    for (let i = 0; i < this.n; i++) {
      const o = s.owner[i]!;
      const f = s.faith[i]!;
      if (o < 0 || f < 0 || this.civ(o).origin === 'blight') continue;
      const u = this.roll(D.Spread, i);
      const l = this.lanes[i]!;
      const j = l[Math.floor(u * l.length)]!;
      const oj = s.owner[j]!;
      if (oj < 0 || s.faith[j] === f || this.civ(oj).origin === 'blight') continue;
      const cj = this.civ(oj);
      let p = s.faith[j]! < 0 ? 0.13 : 0.028;
      if (cj.faith === f) p *= 3;
      else if (cj.faith >= 0) p *= 0.4;
      if (this.civ(o).gov === 'synod') p *= 1.5;
      if (this.roll(D.Conv, i, j) < p) s.faith[j] = f;
    }
    for (const id of s.live) {
      const c = this.civ(id);
      const mine = new Map<number, number>();
      let all = 0;
      for (let i = 0; i < this.n; i++)
        if (s.owner[i] === id) {
          all += s.pop[i]!;
          if (s.faith[i]! >= 0) mine.set(s.faith[i]!, (mine.get(s.faith[i]!) ?? 0) + s.pop[i]!);
        }
      for (const [f, v] of mine)
        if (f !== c.faith && v > all * (c.faith < 0 ? 0.45 : 0.6)) {
          const old = c.faith;
          c.faith = f;
          this.emit('adopt', 2, c.capital, [id], [s.faiths[f]!.ev], { faith: s.faiths[f]!.name, old: old >= 0 ? s.faiths[old]!.name : '' });
          break;
        }
    }
    // A faith that covers too much ground stops agreeing with itself.
    for (const [f, v] of count) {
      if (v < 24 || v < this.n * 0.24 || count.size > 6 || this.roll(D.Schism, f) > 0.011) continue;
      const home = s.faiths[f]!.home;
      let seat = -1;
      let d = -1;
      for (let i = 0; i < this.n; i++)
        if (s.faith[i] === f && s.owner[i]! >= 0 && this.civ(s.owner[i]!).origin !== 'blight') {
          const x = (sq(this.g.stars[i]!.x - this.g.stars[home]!.x) + sq(this.g.stars[i]!.z - this.g.stars[home]!.z)) * (0.6 + 0.8 * this.roll(D.Schism, f, i));
          if (x > d) {
            d = x;
            seat = i;
          }
        }
      if (seat < 0) continue;
      const part = [seat];
      const most = Math.floor(v * (0.25 + 0.25 * this.roll(D.Schism, f, 9998)));
      for (let k = 0; k < part.length && part.length < most; k++) for (const j of this.lanes[part[k]!]!) if (part.length < most && s.faith[j] === f && !part.includes(j)) part.push(j);
      const g = this.faithBorn(seat, f, [s.faiths[f]!.ev]);
      for (const i of part) s.faith[i] = g;
    }
  }

  private faithBorn(i: number, parent: number, because: number[]): number {
    const s = this.s;
    const id = s.faiths.length;
    const o = s.owner[i]!;
    const lang = o >= 0 ? this.civ(o).lang : 0;
    const name = this.name(hash(this.seed, i, s.t, 12), lang, 'person');
    let ink = 0;
    let least = 1e9;
    for (let k = 0; k < INK_COUNT; k++) {
      let cost = roll(this.seed, id, 701, k);
      for (const f of s.faiths) if (f.ink === k) cost += 10;
      if (cost < least) {
        least = cost;
        ink = k;
      }
    }
    const old = parent >= 0 ? s.faiths[parent]!.name : '';
    const ev = this.emit(parent >= 0 ? 'schism' : 'prophet', parent >= 0 ? 4 : 3, i, o >= 0 ? [o] : [], because, { faith: name, old });
    s.faiths.push({ id, name, ink, home: i, parent, ev, born: s.t });
    s.faith[i] = id;
    return id;
  }

  private omens(): void {
    const s = this.s;
    const year = s.t / TPY;
    // Plague starts where people are packed together.
    if (!s.plague && year > 60 && this.roll(D.Plague) < 0.0095 * this.mood.woe) {
      let best = -1;
      let v = 0;
      for (let i = 0; i < this.n; i++) {
        const o = s.owner[i]!;
        if (o < 0 || this.civ(o).origin === 'blight') continue;
        const x = s.pop[i]! * (0.4 + this.roll(D.Plague, i + 1)) + s.unrest[i]! * 0.05;
        if (x > v) {
          v = x;
          best = i;
        }
      }
      if (best >= 0) this.outbreak(best, this.blame(this.civ(s.owner[best]!).woe, 14));
    }
    // New peoples, as long as there is room for them.
    let free = 0;
    let seat = -1;
    let v = 0;
    for (let i = 0; i < this.n; i++) {
      if (s.owner[i] !== -1 || this.g.stars[i]!.site) continue;
      free++;
      const x = this.g.stars[i]!.hab * (1 - s.ruin[i]!) * (0.4 + this.roll(D.Late, i));
      if (x > v) {
        v = x;
        seat = i;
      }
    }
    if (seat >= 0 && v > 0.45 && free > this.n * 0.06 && s.live.length < 15 && this.roll(D.Late, 9999) < 0.012) this.lateBloom(seat, []);
    if (!s.blight && year > 260 && year - s.blightEnd / TPY > 210) {
      const p = clamp((year - Math.max(260, s.blightEnd / TPY + 210)) * 0.00009, 0.0014, 0.02) * this.mood.woe;
      if (this.roll(D.BlightGo) < p) this.blightBorn(-1, null, []);
    }
  }

  private lateBloom(i: number, because: number[]): Civ {
    const s = this.s;
    const lang = hash(this.seed, i, s.t, 6) % LANGUAGES.length;
    const c = this.found(i, [i], 'late', { lang, parent: -1, because, imp: 3 });
    s.pop[i] = Math.max(s.pop[i]!, 4);
    s.dev[i] = Math.max(s.dev[i]!, 34);
    c.tech = Math.max(1, s.topTech * 0.62);
    c.fleet = 14;
    c.money = 45;
    return c;
  }

  private outbreak(i: number, because: number[]): void {
    const s = this.s;
    const o = s.owner[i]!;
    const lang = o >= 0 ? this.civ(o).lang : 0;
    const name = makeName(hash(this.seed, i, s.t, 13), lang, 'person', new Set());
    const ev = this.emit('plague', 4, i, o >= 0 ? [o] : [], because, { name, sys: s.name[i]! });
    s.plague = { key: hash(this.seed, i, s.t), name, ev, start: s.t, dead: 0 };
    s.plagues++;
    s.sick[i] = 12;
  }

  private plagueTick(): void {
    const s = this.s;
    const g = s.plague!;
    let sick = 0;
    const next: number[] = [];
    for (let i = 0; i < this.n; i++) {
      if (s.sick[i]! <= 0) continue;
      sick++;
      const d = s.pop[i]! * 0.02;
      s.pop[i]! -= d;
      g.dead += d;
      const o = s.owner[i]!;
      if (--s.sick[i]! === 0) s.immune[i] = s.t + TPY * 60;
      for (const j of this.lanes[i]!) if (this.roll(D.Infect, i, j) < 0.075) next.push(j);
      if (o >= 0 && i === this.civ(o).capital)
        for (const x of s.live) if (x !== o && (this.rel(o, x)?.trade ?? 0) > 6 && this.roll(D.Infect, i, 5000 + this.civ(x).capital) < 0.05) next.push(this.civ(x).capital);
    }
    for (const j of next) {
      const o = s.owner[j]!;
      if (o < 0 || this.civ(o).origin === 'blight' || s.sick[j]! > 0 || s.immune[j]! > s.t) continue;
      s.sick[j] = 8 + Math.floor(this.roll(D.PlagueSev, j) * 10);
      const c = this.civ(o);
      if (c.woe.e !== g.ev) this.woe(c, g.ev, 20);
      c.stab -= 1.6;
    }
    if (!sick) {
      this.emit('plagueEnd', 2, -1, [], [g.ev], { name: g.name, dead: Math.round(g.dead * 10) / 10, years: Math.max(1, Math.round((s.t - g.start) / TPY)) });
      s.plague = null;
    }
  }

  // ---------------------------------------------------------------- the great dangers

  private blightBorn(at: number, forced: BlightType | null, because: number[]): void {
    const s = this.s;
    if (s.blight) return;
    const gate = s.works.find((w) => w.type === 'gate' && w.done >= 0);
    let type = forced ?? BLIGHTS[Math.floor(this.roll(D.BlightType) * 3)]!;
    let wise: Civ | null = null;
    for (const id of s.live) if (!wise || this.civ(id).tech > wise.tech) wise = this.civ(id);
    let seat = at;
    const why = because.slice();
    if (seat < 0) {
      if (type === 'machine' && wise && wise.size > 3) {
        const own = this.systems(wise.id).filter((i) => i !== wise!.capital);
        own.sort((a, b) => s.dev[b]! - s.dev[a]! || a - b);
        seat = own[0]!;
        why.push(...this.blame(wise.boon, 1));
      } else if (type === 'breach') {
        seat = gate ? gate.sys : Math.floor(this.roll(D.BlightType, 2) * Math.min(12, this.n));
        if (gate) why.push(gate.ev);
      } else {
        type = 'swarm';
        seat = this.n - 1 - Math.floor(this.roll(D.BlightType, 3) * 8);
      }
    }
    let force = 0;
    for (const id of s.live) force += this.strength(this.civ(id));
    const id = s.civs.length;
    const key = hash(this.seed, seat, s.t, 32);
    s.civs.push({
      id, key, root: type, form: 0, gov: 'host', lang: 0, ink: -1, born: s.t, died: -1, origin: 'blight', parent: -1, bornEvent: s.nextEvent, capital: seat,
      ethos: { war: 1, trade: -1, zeal: 0, open: -1, learn: 0 }, ruler: { name: '', trait: 'ruthless', born: 0, since: s.t },
      tech: 1, money: 0, fleet: 0, stab: 100, vigor: 1, weary: 0, fame: 0, faith: -1, golden: 0, goldenEv: -1, woe: { e: -1, w: 0 }, boon: { e: -1, w: 0 }, rise: -1, allies: [],
      size: 0, dev: 0, pop: 0, unrest: 0, over: 0, power: 0, share: 0, peak: 0,
    });
    const host = s.owner[seat]!;
    const ev = this.emit('blight', 5, seat, host >= 0 ? [id, host] : [id], why, { type });
    s.blight = { id, type, ev, start: s.t, force: Math.max(120, force * (0.75 + 0.55 * this.roll(D.BlightGo, 7)) * (type === 'breach' ? 0.7 : 1)), size: 0, peak: 0 };
    s.blights++;
    this.consume(s.blight, seat, -1);
    if (type === 'machine') for (const j of this.lanes[seat]!.slice(0, 3)) this.consume(s.blight, j, -1);
    if (host >= 0) this.woe(this.civ(host), ev, 60);
  }

  private consume(b: Blight, i: number, ev: number): void {
    const s = this.s;
    const o = s.owner[i]!;
    if (o === b.id) return;
    if (o >= 0) {
      const c = this.civ(o);
      const e = this.emit('blightFall', c.capital === i ? 3 : 1, i, [b.id, o], [ev >= 0 ? ev : b.ev], { type: b.type, capital: c.capital === i ? 1 : 0 });
      this.woe(c, e, c.capital === i ? 55 : 26);
      if (s.works.some((w) => w.sys === i)) this.loseWork(i, [e]);
    }
    s.owner[i] = b.id;
    s.occ[i] = -1;
    s.pop[i] = 0;
    s.dev[i] = 1;
    s.sick[i] = 0;
    s.faith[i] = -1;
    s.took[i] = b.ev;
    if (!s.name[i]) s.name[i] = this.g.stars[i]!.code;
    b.size++;
    b.peak = Math.max(b.peak, b.size);
    this.civ(b.id).peak = b.peak;
    if (o >= 0) {
      const c = this.civ(o);
      if (c.capital === i) this.moveCapital(c);
    }
  }

  private blightTick(b: Blight): void {
    const s = this.s;
    const edge: [number, number][] = [];
    let size = 0;
    for (let i = 0; i < this.n; i++) {
      if (s.owner[i] !== b.id) continue;
      size++;
      s.ruin[i] = 0.9;
      for (const j of this.lanes[i]!) if (s.owner[j] !== b.id) edge.push([i, j]);
    }
    b.size = size;
    const young = (s.t - b.start) / TPY;
    // It feeds on what it takes, then starves.
    b.force *= young < 14 ? 1.004 : 0.988;
    const tries = 1 + Math.floor(size / 14);
    for (let k = 0; k < tries && edge.length; k++) {
      if (this.roll(D.BlightGrow, k) > 0.42) continue;
      const [, j] = edge[Math.floor(this.roll(D.BlightHit, k) * edge.length)]!;
      const o = s.owner[j]!;
      if (o === b.id) continue;
      const push = b.force / (1.6 + size * 0.05);
      const hold = o < 0 ? 4 : this.strength(this.civ(o)) * 0.55 * (1 + s.dev[j]! * 0.004);
      if (this.roll(D.BlightHit, k, 1) < push / (push + hold)) {
        this.consume(b, j, -1);
        if (o >= 0) this.civ(o).fleet *= 0.96;
      } else {
        b.force *= 0.975;
        if (o >= 0) this.civ(o).fleet *= 0.98;
      }
    }
    // Everybody next to it fights back.
    const done = new Set<number>();
    for (const [i, j] of edge) {
      const o = s.owner[j]!;
      if (o < 0 || o === b.id || done.has(o) || s.owner[i] !== b.id) continue;
      done.add(o);
      const c = this.civ(o);
      const f = this.strength(c);
      const push = b.force / (1.6 + b.size * 0.09);
      if (this.roll(D.BlightHit, 700 + o) < (0.3 * f) / (f + push)) {
        s.owner[i] = o;
        s.core[i] = o;
        s.integ[i] = 0.6;
        s.pop[i] = 0.2;
        s.dev[i] = 2;
        s.took[i] = b.ev;
        s.unrest[i] = 20;
        b.size--;
        b.force *= 0.965;
        c.fame += 1.5;
        c.weary += 0.4;
      }
    }
    if (b.size <= 0 || b.force < 22) {
      const id = b.id;
      const names = s.live.slice().sort((x, y) => this.civ(y).fame - this.civ(x).fame).slice(0, 2);
      this.emit('blightEnd', 5, this.civ(id).capital, [id, ...names], [b.ev], { type: b.type, years: Math.max(1, Math.round(young)), peak: b.peak });
      for (let i = 0; i < this.n; i++)
        if (s.owner[i] === id) {
          s.owner[i] = -1;
          s.ruin[i] = 0.85;
          if (s.name[i] === this.g.stars[i]!.code) s.name[i] = '';
        }
      this.civ(id).died = s.t;
      s.blight = null;
      s.blightEnd = s.t;
      for (const x of s.live) this.civ(x).vigor = clamp(this.civ(x).vigor + 0.15, 0, 1);
    }
  }

  // ---------------------------------------------------------------- the Concord

  private concordYear(): void {
    const s = this.s;
    const k = s.concord;
    if (!k) {
      if (s.t < TPY * 45 || s.live.length < 5) return;
      let sum = 0;
      let n = 0;
      const willing: number[] = [];
      for (const a of s.live) {
        let t = 0;
        let m = 0;
        for (const b of s.live)
          if (a !== b) {
            const r = this.rel(a, b);
            if (r && r.met >= 0) {
              t += r.att;
              m++;
            }
          }
        if (m && t / m > -6) willing.push(a);
        sum += t;
        n += m;
      }
      const mean = n ? sum / n : -50;
      const after = s.greatWar >= 0;
      if (willing.length < 5 || mean < -4 || this.roll(D.Concord) > (after ? 0.035 : 0.01)) return;
      let seat = -1;
      let v = 1e9;
      for (let i = 0; i < this.n; i++) {
        if (s.owner[i]! < 0) continue;
        let d = 0;
        for (const c of willing) d += Math.sqrt(sq(this.g.stars[i]!.x - this.g.stars[this.civ(c).capital]!.x) + sq(this.g.stars[i]!.z - this.g.stars[this.civ(c).capital]!.z));
        if (d < v) {
          v = d;
          seat = i;
        }
      }
      s.concords++;
      const ev = this.emit('concord', 4, seat, willing, after ? [s.greatWar] : [], { n: willing.length, nth: s.concords });
      s.concord = { ev, start: s.t, seat, members: willing, trust: 62, next: s.t + TPY * 6, held: 0 };
      s.greatWar = NOWHERE;
      return;
    }
    let sum = 0;
    let n = 0;
    for (const a of k.members)
      for (const b of k.members)
        if (a < b) {
          sum += this.rel(a, b)?.att ?? 0;
          n++;
        }
    // Every year at peace makes the war it was founded to prevent a little harder to remember.
    k.trust = clamp(k.trust + (n ? sum / n : -20) * 0.045 - 0.5 - ((s.t - k.start) / TPY) * 0.008, 0, 100);
    for (const c of s.live) if (!k.members.includes(c) && this.roll(D.Concord, c) < 0.04 && s.t - this.civ(c).born > TPY * 10) k.members.push(c);
    if (k.trust <= 0 || k.members.length < 3) {
      const e = this.emit('concordEnd', 4, k.seat, k.members.slice(0, 3), [s.wars.length ? s.wars.reduce((a, b) => (b.great ? b : a)).ev : k.ev], { years: Math.round((s.t - k.start) / TPY), held: k.held });
      s.concord = null;
      for (const c of s.live) this.woe(this.civ(c), e, 10);
      return;
    }
    if (s.t >= k.next) {
      k.next = s.t + TPY * (9 + Math.floor(this.roll(D.Resolve) * 9));
      k.held++;
      const what = ['research', 'trade', 'colonies', 'fund', 'frontier'][Math.floor(this.roll(D.Resolve, 1) * 5)]!;
      let yes = 0;
      let no = 0;
      for (const id of k.members) {
        const c = this.civ(id);
        const lean = what === 'research' ? c.ethos.learn : what === 'trade' ? c.ethos.trade : what === 'frontier' ? -c.ethos.war : c.ethos.open;
        if (this.roll(D.Vote, c.key) < 0.55 + lean * 0.3 + (k.trust - 50) * 0.004) yes++;
        else no++;
      }
      const pass = yes > no;
      this.emit('resolution', 1, k.seat, k.members.slice(0, 1), [k.ev], { what, pass: pass ? 1 : 0, yes, no });
      if (!pass) {
        k.trust -= 5;
        return;
      }
      k.trust += 4;
      for (const id of k.members) {
        const c = this.civ(id);
        if (what === 'research') c.tech += 0.05;
        else if (what === 'trade') c.money += 18;
        else if (what === 'colonies') c.stab += 5;
        else if (what === 'fund') c.weary *= 0.7;
        else for (const o of k.members) if (o > id) this.mustRel(id, o).grudge *= 0.7;
      }
    }
  }

  // ---------------------------------------------------------------- what people will call this time

  private judgeEra(): void {
    const s = this.s;
    const live = s.live.map((id) => this.civ(id)).sort((a, b) => b.share - a.share || a.id - b.id);
    let dev = 0;
    let free = 0;
    for (let i = 0; i < this.n; i++) {
      if (s.owner[i] === -1) free++;
      else dev += s.dev[i]!;
    }
    s.devPeak = Math.max(dev, s.devPeak * 0.985);
    let fighting = 0;
    const inWar = new Set<number>();
    for (const w of s.wars) for (const c of [...w.sa, ...w.sb]) inWar.add(c);
    for (const c of inWar) fighting += this.civ(c).share;
    let type: EraType = 'balance';
    let civs: number[] = [];
    if (s.blight && s.blight.size > this.n * 0.05) {
      type = 'blight';
      civs = [s.blight.id];
    } else if (live[0] && live[0].share > 0.37) {
      type = 'hegemony';
      civs = [live[0].id];
    } else if (dev < s.devPeak * 0.8 && s.t > TPY * 120) type = 'dark';
    else if (free > this.n * 0.42 && s.t < TPY * 260) type = 'settling';
    else if (fighting > 0.52) type = 'war';
    else if (live[1] && live[0]!.share > 0.21 && live[1].share > 0.17 && live[0]!.share + live[1].share > 0.44) {
      type = 'rivalry';
      civs = [live[0]!.id, live[1].id].sort((a, b) => a - b);
    } else if (s.concord) type = 'concord';
    else if (live.length >= 14) type = 'splinter';
    const same = type === s.era.type && civs.join() === s.era.civs.join();
    if (same) {
      s.eraVotes = 0;
      return;
    }
    if (type === s.eraNext && civs.join() === s.eraNextCivs.join()) s.eraVotes++;
    else {
      s.eraNext = type;
      s.eraNextCivs = civs;
      s.eraVotes = 1;
    }
    const age = (s.t - s.era.start) / TPY;
    const urgent = type === 'blight' || s.era.type === 'blight';
    if (s.eraVotes < (urgent ? 1 : 4) || age < (urgent ? 8 : 36)) return;
    const n = (s.eraCounts[type] ?? 0) + 1;
    s.eraCounts[type] = n;
    s.era = { type, civs, start: s.t, n };
    s.eraVotes = 0;
    this.emit('era', 0, -1, civs, [], { type, n });
  }

  // ---------------------------------------------------------------- the observer

  /** Whether an act makes sense for this target right now. */
  can(a: Act): boolean {
    const s = this.s;
    const c = s.civs[a.civ];
    const alive = !!c && c.died < 0 && c.origin !== 'blight';
    const o = a.sys >= 0 && a.sys < this.n ? s.owner[a.sys]! : -2;
    switch (a.type) {
      case 'golden':
        return alive && c!.golden <= s.t;
      case 'tech':
      case 'death':
        return alive;
      case 'peace':
        return alive && this.warsOf(a.civ) > 0;
      case 'feud':
        return alive && s.live.length > 1;
      case 'revolt':
        return alive && c!.size >= 3 && s.live.length <= 26;
      case 'nova':
        return o >= 0 && this.civ(o).origin !== 'blight';
      case 'seed':
        return o === -1 && s.live.length <= 26;
      case 'awaken':
        return a.sys >= 0 && !!this.g.stars[a.sys]?.site && !s.dug[a.sys] && (o === -1 || (o >= 0 && this.civ(o).origin !== 'blight' && this.civ(o).capital !== a.sys)) && s.live.length <= 26;
      case 'blight':
        return a.sys >= 0 && o !== -2 && !s.blight;
    }
  }

  private act(a: Act): void {
    if (!this.can(a)) return;
    const s = this.s;
    const c = a.civ >= 0 ? this.civ(a.civ) : null;
    const where = a.sys >= 0 ? a.sys : c ? c.capital : -1;
    const own = s.owner[where] ?? -1;
    const civs = c ? [c.id] : own >= 0 && this.civ(own).origin !== 'blight' ? [own] : [];
    const p: Ev['p'] = { act: a.type };
    let foe: Civ | null = null;
    if (a.type === 'feud' && c) {
      let v = 1e9;
      for (const o of s.live) {
        const r = this.rel(c.id, o);
        if (o === c.id || !r) continue;
        const x = r.att - r.near * 12;
        if (x < v) {
          v = x;
          foe = this.civ(o);
        }
      }
      if (!foe) return;
      civs.push(foe.id);
    }
    if (a.type === 'death' && c) p.ruler = c.ruler.name;
    if (a.type === 'nova') p.sys = s.name[where]!;
    const e = this.emit('act', 4, where, civs, [], p);
    switch (a.type) {
      case 'golden':
        c!.golden = s.t + TPY * 40;
        c!.goldenEv = e;
        c!.stab = Math.min(100, c!.stab + 22);
        c!.vigor = clamp(c!.vigor + 0.35, 0, 1);
        c!.money += 90;
        c!.fame += 25;
        c!.boon = { e, w: 80 };
        break;
      case 'tech':
        c!.tech += 1.4;
        c!.fleet *= 1.25;
        c!.boon = { e, w: 80 };
        break;
      case 'peace':
        for (const w of s.wars.slice())
          if (w.sa.includes(c!.id) || w.sb.includes(c!.id)) {
            w.score = 0;
            this.endWar(w, true);
            for (const x of w.sa)
              for (const y of w.sb) {
                const r = this.rel(x, y);
                if (r) {
                  r.truce = s.t + TPY * 25;
                  r.treaty = e;
                  r.att = Math.max(r.att, -5);
                  r.grudge *= 0.5;
                }
              }
          }
        break;
      case 'feud': {
        const r = this.mustRel(c!.id, foe!.id);
        r.att = -85;
        r.grudge = 75;
        r.inc = e;
        r.incAt = s.t;
        r.truce = 0;
        if (r.ally >= 0) {
          r.ally = -1;
          c!.allies = c!.allies.filter((x) => x !== foe!.id);
          foe!.allies = foe!.allies.filter((x) => x !== c!.id);
        }
        break;
      }
      case 'revolt': {
        let seat = -1;
        for (let i = 0; i < this.n; i++) if (s.owner[i] === c!.id && i !== c!.capital && s.occ[i]! < 0 && (seat < 0 || s.unrest[i]! + s.hops[i]! * 4 > s.unrest[seat]! + s.hops[seat]! * 4)) seat = i;
        if (a.sys >= 0 && s.owner[a.sys] === c!.id && a.sys !== c!.capital) seat = a.sys;
        c!.woe = { e, w: 60 };
        c!.stab -= 15;
        if (seat >= 0) {
          for (const j of this.lanes[seat]!) if (s.owner[j] === c!.id) s.unrest[j] = Math.max(s.unrest[j]!, 60);
          s.pop[seat] = Math.max(s.pop[seat]!, 3);
          this.breakAway(c!, seat, [e]);
        }
        break;
      }
      case 'nova': {
        const o = this.civ(s.owner[where]!);
        s.pop[where]! *= 0.2;
        s.dev[where]! *= 0.15;
        s.ruin[where] = 0.8;
        s.unrest[where] = Math.min(100, s.unrest[where]! + 35);
        for (const j of this.lanes[where]!) {
          s.pop[j]! *= 0.75;
          s.dev[j]! *= 0.7;
        }
        o.stab -= where === o.capital ? 26 : 10;
        o.woe = { e, w: 70 };
        if (s.works.some((w) => w.sys === where)) this.loseWork(where, [e]);
        break;
      }
      case 'death':
        c!.woe = { e, w: 45 };
        c!.stab -= 8;
        this.succeed(c!, 'killed', [e]);
        break;
      case 'seed':
        this.lateBloom(where, [e]);
        break;
      case 'awaken':
        this.awaken(where, [e]);
        break;
      case 'blight':
        this.blightBorn(where, null, [e]);
        break;
    }
    this.measure();
  }

  year(): number {
    return YEAR0 + this.s.t / TPY;
  }
}
