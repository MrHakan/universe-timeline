import { batch, computed, effect, signal } from '@preact/signals';
import { Cosmos } from '../sim/cosmos';
import type { Settings } from '../sim/galaxy';
import { baseOf, galaxyName, memberOf } from '../sim/universe';
import { decodeRecipe, DEFAULTS, encodeRecipe, ENGINE_VERSION, Timeline, type Recipe } from '../sim/timeline';
import { tickOf, TPY, YEAR0, yearOf, type ActType, type Civ, type Ev } from '../sim/types';
import { en } from '../text/en';
import type { Source } from '../text/piece';
import { tr } from '../text/tr';
import type { Depth, Overlay, ViewName } from '../view/galaxy-view';

export type Chosen = { k: 'civ'; id: number } | { k: 'sys'; id: number } | { k: 'ev'; id: number } | { k: 'faith'; id: number };
export type Tab = 'chronicle' | 'powers' | 'timelines';
export type Modal = 'new' | 'help' | 'poster' | null;

export const SPEEDS = [1, 5, 25, 100];
const STORE = 'universe-timeline.v2';
const LANG = 'universe-timeline.lang';

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string): void => {
  try {
    localStorage.setItem(k, v);
  } catch {
    // Private windows may refuse; the link in the address bar still holds everything.
  }
};

const startLang = (): 'tr' | 'en' => {
  const s = read(LANG);
  if (s === 'tr' || s === 'en') return s;
  return navigator.languages?.some((l) => l.toLowerCase().startsWith('tr')) ? 'tr' : 'en';
};

export const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const lang = signal<'tr' | 'en'>(startLang());
export const L = computed(() => (lang.value === 'tr' ? tr : en));
export const setLang = (l: 'tr' | 'en'): void => {
  lang.value = l;
  write(LANG, l);
};

export const lines = signal<Timeline[]>([]);
export const active = signal<Timeline>(null as unknown as Timeline);
/** The moment being looked at. */
export const tick = signal(0);
export const playing = signal(false);
export const speed = signal(0);
export const overlay = signal<Overlay>('rule');
export const view = signal<ViewName>('map');
/** How far in we are, which star we are inside, and which of its worlds we are looking at. */
export const layer = signal<Depth>('galaxy');
export const inside = signal(-1);
export const planet = signal(-1);
/** The galaxy being looked at and its neighbours. */
export const cosmos = signal<Cosmos>(null as unknown as Cosmos);
export const follow = signal(false);
export const chosen = signal<Chosen[]>([]);
export const tab = signal<Tab>('chronicle');
export const modal = signal<Modal>(null);
export const tracing = signal<number>(-1);
export const least = signal<1 | 3>(3);
export const toast = signal<{ text: string; n: number } | null>(null);
export const caption = signal<{ e: Ev; n: number } | null>(null);
export const opening = signal(false);
export const noGl = signal(false);
/** Bumped when a timeline grows or changes, for parts of the page that read it directly. */
export const grown = signal(0);

/** The same moment, but updated only a few times a second while time runs. Panels read this one. */
export const slow = signal(0);
effect(() => {
  const t = tick.value;
  if (!playing.value) slow.value = t;
});

export const year = computed(() => yearOf(slow.value));
export const current = computed<Chosen | null>(() => chosen.value[chosen.value.length - 1] ?? null);
/** The galaxy at that moment. Wrapped, because the state object itself is reused from one moment to the next. */
export const state = computed(() => {
  void grown.value;
  return { s: active.value.stateAt(slow.value), at: slow.value };
});

const sources = new WeakMap<Timeline, Source>();
export const sourceOf = (t: Timeline): Source => {
  let s = sources.get(t);
  if (!s) {
    s = { civ: (i) => t.now.civs[i]!, star: (i) => t.now.name[i] || t.world.galaxy.stars[i]!.code, faith: (n) => t.now.faiths.findIndex((f) => f.name === n), log: t.log };
    sources.set(t, s);
  }
  return s;
};

export const say = (text: string): void => {
  toast.value = { text, n: (toast.value?.n ?? 0) + 1 };
};

// ------------------------------------------------------------------ choosing things

export const choose = (c: Chosen): void => {
  const now = current.value;
  if (now && now.k === c.k && now.id === c.id) return;
  if (c.k !== 'ev') tracing.value = -1;
  chosen.value = [...chosen.value.slice(-12), c];
};
export const back = (): void => {
  tracing.value = -1;
  chosen.value = chosen.value.slice(0, -1);
};
export const clear = (): void => {
  tracing.value = -1;
  chosen.value = [];
};

export const seek = (t: number): void => {
  tick.value = Math.max(0, Math.min(Math.round(t), active.value.head));
  slow.value = tick.value;
};

/** Civilization to emphasise: the one chosen, or the owner of the chosen star. */
export const focus = computed(() => {
  const c = current.value;
  return c?.k === 'civ' ? c.id : -1;
});
export const focusFaith = computed(() => {
  const c = current.value;
  return c?.k === 'faith' ? c.id : -1;
});

// ------------------------------------------------------------------ the universe

/** Galaxies already visited, with every branch of their histories. */
const visited = new Map<string, { lines: Timeline[]; active: Timeline }>();
/** The same, from a saved file, until somebody goes there again. */
const asleep = new Map<string, Saved>();

/** Somebody may arrive by a link to a neighbour. Then the first galaxy is the one its seed names. */
const homeOf = (s: Settings): Settings => (memberOf(s.seed) ? { ...DEFAULTS, seed: baseOf(s.seed) } : s);
const settle = (t: Timeline, home = homeOf(t.world.settings)): void => {
  const c = cosmos.peek();
  if (!c || JSON.stringify(c.first) !== JSON.stringify(home)) {
    visited.clear();
    asleep.clear();
    cosmos.value = new Cosmos(home);
  }
  cosmos.value.adopt(t);
};
effect(() => {
  const t = active.value;
  if (t && cosmos.value && baseOf(t.world.settings.seed) === baseOf(cosmos.value.first.seed)) cosmos.value.adopt(t);
});

export const galaxyNameOf = (t: Timeline): string => galaxyName(t.world.settings.seed);

/** Go to another galaxy of the same universe. The year stays what it is. */
export const enter = (k: number): void => {
  const c = cosmos.value;
  const from = active.value;
  if (memberOf(from.world.settings.seed) === k) return;
  visited.set(from.world.settings.seed, { lines: lines.value, active: from });
  const seed = c.settings[k]!.seed;
  const slept = asleep.get(seed);
  const known = visited.get(seed) ?? (slept && build(slept)) ?? null;
  asleep.delete(seed);
  const t = known?.active ?? adopt(c.line(k));
  t.advance(tick.value);
  batch(() => {
    clear();
    caption.value = null;
    lines.value = known?.lines ?? [t];
    active.value = t;
    grown.value++;
  });
  remember();
};

// ------------------------------------------------------------------ timelines

let ids = 0;
const adopt = (t: Timeline): Timeline => {
  t.id = ++ids;
  return t;
};
export const nameOfLine = (t: Timeline): string => (t.forkOf ? L.value.ui.whatIf(yearOf(t.forkAt)) : L.value.ui.original);

export const go = (t: Timeline): void => {
  batch(() => {
    // Civilizations founded after the split are not the same ones, so let go of what was chosen.
    clear();
    active.value = t;
    if (tick.value > t.head) t.advance(tick.value);
    grown.value++;
  });
};

export const intervene = (type: ActType, civ: number, sys: number): void => {
  const t = active.value;
  const at = tick.value;
  if (!t.can(at, type, civ, sys)) return;
  const head = t.head;
  const u = t.intervene(at, { type, civ, sys });
  batch(() => {
    if (u !== t) {
      adopt(u);
      // Let the new history catch up with the old one, so that the two can be compared at once.
      u.advance(head);
      lines.value = [...lines.value, u];
      active.value = u;
    }
    grown.value++;
    tick.value = at + 1;
    const e = u.log.findLast((x) => x.kind === 'act' && x.t === at + 1);
    chosen.value = e ? [{ k: 'ev', id: e.id }] : [];
    tracing.value = -1;
    if (e) caption.value = { e, n: (caption.value?.n ?? 0) + 1 };
  });
  remember();
};

export const drop = (t: Timeline): void => {
  if (!t.forkOf) return;
  const gone = new Set([t]);
  for (const x of lines.value) if (x.forkOf && gone.has(x.forkOf)) gone.add(x);
  const kept = lines.value.filter((x) => !gone.has(x));
  if (gone.has(active.value)) go(t.forkOf);
  lines.value = kept;
  say(L.value.ui.removed);
  remember();
};

export const start = (settings: Settings): Timeline => {
  const t = adopt(new Timeline({ settings, acts: [] }));
  batch(() => {
    clear();
    settle(t, settings);
    lines.value = [t];
    active.value = t;
    tick.value = 0;
    caption.value = null;
    grown.value++;
  });
  return t;
};

/** Rebuild a history from its recipe. If somebody intervened in it, rebuild the untouched original as well. */
const rebuild = (r: Recipe, upTo: number): void => {
  const base = adopt(new Timeline({ settings: r.settings, acts: [] }));
  base.advance(upTo);
  let t = base;
  if (r.acts.length) {
    const at = Math.max(0, Math.min(r.acts[0]!.t - 1, base.head));
    t = adopt(new Timeline(r, { base, at, world: base.world }));
    t.advance(upTo);
    t.forkEvent = t.log.findIndex((e) => e.kind === 'act');
  }
  batch(() => {
    settle(t);
    lines.value = t === base ? [base] : [base, t];
    active.value = t;
    tick.value = upTo;
    grown.value++;
  });
};

interface Saved {
  v: number;
  at: number;
  /** The first galaxy of the universe, and those neighbours in whose history somebody intervened. */
  home?: Settings;
  others?: Saved[];
  active: number;
  lines: { recipe: Recipe; head: number; base: number; forkAt: number }[];
}

const pack = (all: Timeline[], now: Timeline): Saved => ({
  v: ENGINE_VERSION,
  at: tick.value,
  active: all.indexOf(now),
  lines: all.map((t) => ({ recipe: t.recipe, head: t.head, base: t.forkOf ? all.indexOf(t.forkOf) : -1, forkAt: t.forkAt })),
});
const snapshot = (): Saved => {
  const here = active.value.world.settings.seed;
  const others = [...visited].filter(([seed, x]) => seed !== here && x.lines.some((t) => t.recipe.acts.length)).map(([, x]) => pack(x.lines, x.active));
  return { ...pack(lines.value, active.value), home: cosmos.value.first, others: [...others, ...asleep.values()] };
};

const build = (s: Saved): { lines: Timeline[]; active: Timeline } | null => {
  if (s?.v !== ENGINE_VERSION || !Array.isArray(s.lines) || !s.lines.length) return null;
  const out: Timeline[] = [];
  for (const l of s.lines.slice(0, 24)) {
    // Go through the link format, which checks every value.
    const r = decodeRecipe(encodeRecipe(l.recipe))?.recipe;
    if (!r) return null;
    const base = l.base >= 0 ? out[l.base] : undefined;
    const t = adopt(base ? new Timeline(r, { base, at: Math.min(l.forkAt, base.head), world: base.world }) : new Timeline(r));
    t.advance(Math.min(60000, Math.max(0, l.head | 0)));
    if (base) t.forkEvent = t.log.findIndex((e) => e.kind === 'act' && e.t > t.forkAt);
    out.push(t);
  }
  return { lines: out, active: out[s.active] ?? out[0]! };
};

const restore = (s: Saved): boolean => {
  const x = build(s);
  if (!x) return false;
  // Check the first galaxy the same way as everything else that comes from outside.
  const home = s.home && decodeRecipe(encodeRecipe({ settings: s.home, acts: [] }))?.recipe.settings;
  const mine = x.active.world.settings;
  batch(() => {
    clear();
    settle(x.active, home && baseOf(home.seed) === baseOf(mine.seed) && !memberOf(home.seed) ? home : homeOf(mine));
    for (const o of Array.isArray(s.others) ? s.others.slice(0, 20) : []) {
      const seed = o?.lines?.[0]?.recipe?.settings?.seed;
      if (typeof seed === 'string' && baseOf(seed) === baseOf(mine.seed)) asleep.set(seed, o);
    }
    lines.value = x.lines;
    active.value = x.active;
    tick.value = Math.max(0, Math.min(s.at | 0, active.value.head));
    grown.value++;
  });
  return true;
};

export const link = (): string => `${location.origin}${location.pathname}#${encodeRecipe(active.value.recipe, yearOf(tick.value))}`;

export const remember = (): void => {
  if (opening.value || !active.value) return;
  write(STORE, JSON.stringify(snapshot()));
  history.replaceState(null, '', `#${encodeRecipe(active.value.recipe, yearOf(tick.value))}`);
};

export const save = (): void => {
  const blob = new Blob([JSON.stringify({ app: 'universe-timeline', ...snapshot() }, null, 1)], { type: 'application/json' });
  download(blob, `universe-timeline-${active.value.world.settings.seed.replace(/[^\w-]+/g, '_')}-${year.value}.json`);
  say(L.value.ui.saved);
};

export const download = (blob: Blob, name: string): void => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

export const openFile = async (f: File): Promise<void> => {
  try {
    const j = JSON.parse(await f.text()) as Saved & { version?: number; seed?: string; systems?: unknown[]; settings?: { systemCount?: number; factionCount?: number; temperament?: Settings['temper'] } };
    if (Array.isArray(j.systems) && typeof j.seed === 'string') {
      // A save from version 1: a full dump of a simulation that is gone. The seed is still good.
      const r = decodeRecipe(new URLSearchParams({ seed: j.seed, stars: String(j.settings?.systemCount ?? ''), civs: String(j.settings?.factionCount ?? ''), mood: j.settings?.temperament ?? '' }).toString());
      if (!r) throw new Error('seed');
      rebuild(r.recipe, 600 * TPY);
      say(L.value.ui.oldFile);
    } else if (!restore(j)) throw new Error('shape');
    remember();
  } catch {
    say(L.value.ui.badFile);
  }
};

/** Decide what to show first. Returns true for a galaxy nobody has seen yet, whose first centuries are still to be told. */
export const boot = (): boolean => {
  const linked = decodeRecipe(location.hash);
  if (linked) {
    const saved = parse(read(STORE));
    // The same link we wrote ourselves: bring back every branch, not just this one.
    if (saved && saved.lines?.[saved.active] && encodeRecipe(saved.lines[saved.active]!.recipe) === encodeRecipe(linked.recipe) && restore(saved)) {
      if (linked.year !== null) seek(tickOf(linked.year));
      return false;
    }
    const last = linked.recipe.acts.reduce((a, x) => Math.max(a, x.t), 0);
    const want = linked.year !== null ? tickOf(Math.min(YEAR0 + 12000, linked.year)) : 600 * TPY;
    rebuild(linked.recipe, Math.max(want, last, 40));
    if (linked.year !== null) seek(want);
    return false;
  }
  const saved = parse(read(STORE));
  if (saved && restore(saved)) return false;
  start(DEFAULTS);
  return true;
};
const parse = (s: string | null): Saved | null => {
  try {
    return s ? (JSON.parse(s) as Saved) : null;
  } catch {
    return null;
  }
};

export const alive = (c: Civ | undefined): boolean => !!c && c.died < 0;
