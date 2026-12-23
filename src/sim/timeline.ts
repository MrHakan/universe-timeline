import { Engine, makeWorld } from './engine';
import type { Settings, Temper } from './galaxy';
import { sq } from './rng';
import { ACTS, cloneState, TPY, type Act, type Ev, type State, type World } from './types';

/** Everything needed to rebuild a history exactly: what the galaxy started as, and what the observer did to it. */
export interface Recipe {
  settings: Settings;
  acts: Act[];
}

/** A stretch of time during which one star belonged to one owner (or one faith). */
export interface Runs {
  star: number[];
  who: number[];
  from: number[];
  /** -1 while the run is still open. */
  to: number[];
  /** Index of the open run for each star, or -1. */
  open: Int32Array;
}

export interface Sample {
  t: number;
  ids: number[];
  share: number[];
}

const KEY_EVERY = TPY * 20;
const newRuns = (n: number): Runs => ({ star: [], who: [], from: [], to: [], open: new Int32Array(n).fill(-1) });

const cutRuns = (r: Runs, t: number): Runs => {
  const out = newRuns(r.open.length);
  for (let i = 0; i < r.star.length; i++) {
    if (r.from[i]! > t) break;
    const open = r.to[i]! < 0 || r.to[i]! > t;
    if (open) out.open[r.star[i]!] = out.star.length;
    out.star.push(r.star[i]!);
    out.who.push(r.who[i]!);
    out.from.push(r.from[i]!);
    out.to.push(open ? -1 : r.to[i]!);
  }
  return out;
};

export class Timeline {
  readonly world: World;
  readonly acts: Act[];
  readonly log: Ev[] = [];
  /** For each event, the events it helped to cause. */
  readonly led: number[][] = [];
  readonly keys: State[] = [];
  readonly power: Sample[] = [];
  owners: Runs;
  faiths: Runs;
  /** Top-to-bottom order of civilizations on the chart: heirs next to those they came from. */
  order: number[] = [];
  /** Bumped whenever recorded history changes in a way drawings must notice. */
  rev = 0;
  forkOf: Timeline | null = null;
  forkAt = 0;
  /** The act that started this branch. */
  forkEvent = -1;
  id = 0;

  private engine: Engine;
  private scratch: Engine | null = null;
  private seenCivs = 0;

  constructor(recipe: Recipe, from?: { base: Timeline; at: number; world: World }) {
    this.acts = recipe.acts.slice().sort((a, b) => a.t - b.t);
    if (!from) {
      this.world = makeWorld(recipe.settings);
      const n = this.world.galaxy.stars.length;
      this.owners = newRuns(n);
      this.faiths = newRuns(n);
      this.engine = new Engine(this.world, null, (e) => this.hear(e));
      this.record();
    } else {
      const { base, at, world } = from;
      this.world = world;
      for (const e of base.log) {
        if (e.t > at) break;
        this.hear(e);
      }
      for (const k of base.keys) if (k.t <= at) this.keys.push(k);
      for (const p of base.power) if (p.t <= at) this.power.push(p);
      this.owners = cutRuns(base.owners, at);
      this.faiths = cutRuns(base.faiths, at);
      const s = base.stateAt(at);
      this.engine = new Engine(world, s, (e) => this.hear(e));
      this.order = base.order.filter((c) => c < s.civs.length);
      this.seenCivs = s.civs.length;
      this.forkOf = base;
      this.forkAt = at;
    }
  }

  get head(): number {
    return this.engine.s.t;
  }

  get recipe(): Recipe {
    return { settings: this.world.settings, acts: this.acts };
  }

  /** The latest recorded state. Read only. */
  get now(): State {
    return this.engine.s;
  }

  private hear(e: Ev): void {
    this.log.push(e);
    this.led.push([]);
    for (const b of e.because) this.led[b]?.push(e.id);
  }

  private record(): void {
    const s = this.engine.s;
    const t = s.t;
    for (const [runs, now] of [[this.owners, s.owner], [this.faiths, s.faith]] as const)
      for (let i = 0; i < now.length; i++) {
        const o = runs.open[i]!;
        const was = o < 0 ? -1 : runs.who[o]!;
        const is = now[i]!;
        if (was === is) continue;
        if (o >= 0) runs.to[o] = t;
        if (is >= 0) {
          runs.open[i] = runs.star.length;
          runs.star.push(i);
          runs.who.push(is);
          runs.from.push(t);
          runs.to.push(-1);
        } else runs.open[i] = -1;
        this.rev++;
      }
    while (this.seenCivs < s.civs.length) this.place(this.seenCivs++);
    if (t % TPY === 0) {
      const ids = s.live.slice();
      if (s.blight) ids.push(s.blight.id);
      this.power.push({ t, ids, share: ids.map((id) => s.civs[id]!.share) });
    }
    if (t % KEY_EVERY === 0) this.keys.push(cloneState(s));
  }

  /** Give a newcomer its place on the chart. */
  private place(id: number): void {
    const s = this.engine.s;
    const c = s.civs[id]!;
    let next = -1;
    const twin = s.civs.find((x) => x.id !== id && x.root === c.root);
    if (twin) next = this.order.indexOf(twin.id);
    if (next < 0 && c.parent >= 0) next = this.order.indexOf(c.parent);
    if (next < 0 && this.order.length) {
      const st = this.world.galaxy.stars;
      let best = Infinity;
      for (const o of s.live) {
        if (o === id || !this.order.includes(o)) continue;
        const k = s.civs[o]!.capital;
        const d = sq(st[k]!.x - st[c.capital]!.x) + sq(st[k]!.z - st[c.capital]!.z);
        if (d < best) {
          best = d;
          next = this.order.indexOf(o);
        }
      }
    }
    this.order.splice(next < 0 ? this.order.length : next + 1, 0, id);
  }

  private actsAt(t: number): Act[] {
    return this.acts.length ? this.acts.filter((a) => a.t === t) : [];
  }

  /** Extend the record. Stops early when `budget` milliseconds have passed. Returns true once `to` is reached. */
  advance(to: number, budget = Infinity): boolean {
    const end = budget === Infinity ? Infinity : performance.now() + budget;
    const e = this.engine;
    while (e.s.t < to) {
      e.step(this.actsAt(e.s.t + 1));
      this.record();
      if ((e.s.t & 15) === 0 && performance.now() > end) return e.s.t >= to;
    }
    return true;
  }

  /** The whole galaxy as it stood at a recorded moment. Read only: it may be reused by the next call. */
  stateAt(t: number): State {
    t = Math.max(0, Math.min(t, this.head));
    if (t === this.head) return this.engine.s;
    const k = this.scratch;
    if (!k || k.s.t > t || t - k.s.t > KEY_EVERY) {
      let key = this.keys[0]!;
      for (let i = this.keys.length - 1; i >= 0; i--)
        if (this.keys[i]!.t <= t) {
          key = this.keys[i]!;
          break;
        }
      if (this.scratch) this.scratch.load(key);
      else this.scratch = new Engine(this.world, key);
    }
    const x = this.scratch!;
    while (x.s.t < t) x.step(this.actsAt(x.s.t + 1));
    return x.s;
  }

  /** Can the observer do this at moment `t`? */
  can(t: number, type: Act['type'], civ: number, sys: number): boolean {
    const s = this.stateAt(t);
    const probe = t === this.head ? this.engine : this.scratch!;
    return probe.s === s && probe.can({ t, type, civ, sys });
  }

  /**
   * Do something. At the edge of recorded history it simply happens next; in the past it splits history,
   * and the timeline you came from stays as it was.
   */
  intervene(t: number, act: Omit<Act, 't'>): Timeline {
    const a: Act = { ...act, t: t + 1 };
    if (t >= this.head) {
      this.acts.push(a);
      this.advance(this.head + 1);
      return this;
    }
    const kept = this.acts.filter((x) => x.t <= t);
    const next = new Timeline({ settings: this.world.settings, acts: [...kept, a] }, { base: this, at: t, world: this.world });
    next.advance(t + 1);
    for (let i = next.log.length - 1; i >= 0; i--)
      if (next.log[i]!.kind === 'act' && next.log[i]!.t === t + 1) {
        next.forkEvent = i;
        break;
      }
    return next;
  }

  /** First event after moment `t`. */
  after(t: number): number {
    let lo = 0;
    let hi = this.log.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (this.log[m]!.t <= t) lo = m + 1;
      else hi = m;
    }
    return lo;
  }

  /** Every later event that can be traced back to this one, up to moment `t`. */
  aftermath(id: number, t = this.head): number[] {
    const seen = new Set<number>();
    const q = [id];
    while (q.length) {
      for (const x of this.led[q.pop()!] ?? []) {
        if (seen.has(x) || this.log[x]!.t > t) continue;
        seen.add(x);
        q.push(x);
      }
    }
    return [...seen].sort((a, b) => a - b);
  }

  /** How many things worth telling happened here, up to moment `t`, that never happened in the timeline this one split from. */
  differs(t: number): number {
    const base = this.forkOf;
    if (!base) return 0;
    // Civilizations are recognised by where and when they were founded, since their numbers may differ.
    const sign = (x: Timeline, e: Ev) => `${e.t}|${e.kind}|${e.sys}|${e.civs.map((c) => x.now.civs[c]!.key).join()}`;
    const known = new Set<string>();
    for (let i = base.after(this.forkAt); i < base.log.length && base.log[i]!.t <= t; i++) known.add(sign(base, base.log[i]!));
    let n = 0;
    for (let i = this.after(this.forkAt); i < this.log.length && this.log[i]!.t <= t; i++) {
      const e = this.log[i]!;
      if (e.imp >= 2 && e.kind !== 'act' && !known.has(sign(this, e))) n++;
    }
    return n;
  }

  /**
   * The story line leading to an event: at each step back, the most important cause.
   * Ordered from the deepest root to the event itself.
   */
  thread(id: number, most = 14): number[] {
    const out = [id];
    let e = this.log[id];
    while (e && e.because.length && out.length < most) {
      let best = -1;
      let v = -Infinity;
      for (const b of e.because) {
        const x = this.log[b];
        if (!x || out.includes(b)) continue;
        const w = x.imp * 10 - (x.kind === 'ruler' ? 12 : 0) + Math.min(6, x.because.length * 3) - (e.t - x.t) / 400;
        if (w > v) {
          v = w;
          best = b;
        }
      }
      if (best < 0) break;
      out.push(best);
      e = this.log[best];
    }
    return out.reverse();
  }
}

// ------------------------------------------------------------------ links

const TEMPERS: Temper[] = ['calm', 'balanced', 'volatile', 'chaos'];
export const STAR_CHOICES = [100, 180, 260];
export const CIV_CHOICES = [6, 10, 14];
export const DEFAULTS: Settings = { seed: 'SOL-2200', stars: 180, civs: 10, temper: 'balanced' };
/** Change this when the simulation changes: the same link would then tell a different story. */
export const ENGINE_VERSION = 2;

export const encodeRecipe = (r: Recipe, year?: number): string => {
  const q = new URLSearchParams();
  q.set('seed', r.settings.seed);
  if (r.settings.stars !== DEFAULTS.stars) q.set('stars', String(r.settings.stars));
  if (r.settings.civs !== DEFAULTS.civs) q.set('civs', String(r.settings.civs));
  if (r.settings.temper !== DEFAULTS.temper) q.set('mood', r.settings.temper);
  if (r.acts.length) q.set('acts', r.acts.map((a) => [a.t, a.type, a.civ, a.sys].join('.')).join('_'));
  if (year !== undefined) q.set('year', String(year));
  q.set('v', String(ENGINE_VERSION));
  return q.toString();
};

export const decodeRecipe = (text: string): { recipe: Recipe; year: number | null; version: number } | null => {
  const q = new URLSearchParams(text.replace(/^[#?]/, ''));
  const typed = q.get('seed') ?? '';
  // The other galaxies of a universe carry a number behind the seed, which must survive.
  const member = /~\d{1,2}$/.exec(typed)?.[0] ?? '';
  const seed = member ? typed.slice(0, typed.length - member.length).slice(0, 40).trim() + member : typed.slice(0, 40).trim();
  if (!seed) return null;
  const near = (v: string | null, from: number[], d: number) => (v && from.includes(+v) ? +v : d);
  const mood = q.get('mood') as Temper | null;
  const acts: Act[] = [];
  for (const part of (q.get('acts') ?? '').split('_').slice(0, 200)) {
    const [t, type, civ, sys] = part.split('.');
    const i = ACTS.indexOf(type as Act['type']);
    if (i < 0 || !Number.isInteger(+t!) || +t! < 1 || +t! > 60000 || !Number.isInteger(+civ!) || !Number.isInteger(+sys!)) continue;
    acts.push({ t: +t!, type: ACTS[i]!, civ: +civ!, sys: +sys! });
  }
  const year = q.get('year');
  return {
    recipe: { settings: { seed, stars: near(q.get('stars'), STAR_CHOICES, DEFAULTS.stars), civs: near(q.get('civs'), CIV_CHOICES, DEFAULTS.civs), temper: mood && TEMPERS.includes(mood) ? mood : DEFAULTS.temper }, acts },
    year: year && Number.isFinite(+year) ? +year : null,
    version: +(q.get('v') ?? 0),
  };
};
