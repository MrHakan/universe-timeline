import type { Galaxy, Settings } from './galaxy';

/** Four ticks to a year. */
export const TPY = 4;
export const YEAR0 = 2200;
export const yearOf = (tick: number): number => YEAR0 + Math.floor(tick / TPY);
export const tickOf = (year: number): number => Math.max(0, Math.round((year - YEAR0) * TPY));

export const GOVS = ['crown', 'republic', 'league', 'synod', 'directorate', 'host'] as const;
export type Gov = (typeof GOVS)[number];
export const TRAITS = ['visionary', 'cautious', 'charismatic', 'ruthless', 'scholar', 'reformer', 'traditionalist', 'strategist', 'merchant', 'mystic'] as const;
export type Trait = (typeof TRAITS)[number];
export const WORKS = ['dyson', 'gate', 'ring', 'archive', 'citadel'] as const;
export type WorkType = (typeof WORKS)[number];
export const BLIGHTS = ['swarm', 'machine', 'breach'] as const;
export type BlightType = (typeof BLIGHTS)[number];
export type Origin = 'first' | 'late' | 'secession' | 'civil' | 'restored' | 'successor' | 'awakened' | 'blight';
export type Grounds = 'border' | 'reclaim' | 'faith' | 'hegemon' | 'incident' | 'revenge' | 'riches' | 'independence' | 'throne';
export type EraType = 'settling' | 'balance' | 'rivalry' | 'hegemony' | 'war' | 'dark' | 'concord' | 'splinter' | 'blight';

/** Something that weighs on a civilization, and the event it came from. */
export interface Mark {
  e: number;
  w: number;
}

export interface Ruler {
  name: string;
  trait: Trait;
  born: number;
  since: number;
}

export interface Ethos {
  war: number;
  trade: number;
  zeal: number;
  open: number;
  learn: number;
}

export interface Civ {
  id: number;
  /** Stable across timelines: made from where and when it was founded, not from a counter. */
  key: number;
  root: string;
  form: number;
  gov: Gov;
  lang: number;
  ink: number;
  born: number;
  died: number;
  origin: Origin;
  parent: number;
  bornEvent: number;
  capital: number;
  ethos: Ethos;
  ruler: Ruler;
  tech: number;
  money: number;
  fleet: number;
  stab: number;
  /** Shared purpose. Full at the founding, worn down by comfort and size. */
  vigor: number;
  weary: number;
  fame: number;
  faith: number;
  golden: number;
  goldenEv: number;
  woe: Mark;
  boon: Mark;
  /** Event that made it the leading power, or -1. */
  rise: number;
  allies: number[];
  size: number;
  dev: number;
  pop: number;
  unrest: number;
  over: number;
  power: number;
  share: number;
  peak: number;
}

export interface Rel {
  a: number;
  b: number;
  att: number;
  grudge: number;
  trade: number;
  truce: number;
  ally: number;
  /** Last grievance between the two, as an event. */
  inc: number;
  incAt: number;
  /** Last treaty between the two, as an event. */
  treaty: number;
  wars: number;
  met: number;
  near: number;
}

export interface War {
  key: number;
  a: number;
  b: number;
  sa: number[];
  sb: number[];
  start: number;
  ev: number;
  grounds: Grounds;
  n: number;
  score: number;
  fights: number;
  idle: number;
  dead: number;
  great: boolean;
}

export interface Faith {
  id: number;
  name: string;
  ink: number;
  home: number;
  parent: number;
  ev: number;
  born: number;
}

export interface Work {
  type: WorkType;
  sys: number;
  to: number;
  civ: number;
  start: number;
  need: number;
  done: number;
  ev: number;
}

export interface Plague {
  key: number;
  name: string;
  ev: number;
  start: number;
  dead: number;
}

export interface Blight {
  id: number;
  type: BlightType;
  ev: number;
  start: number;
  force: number;
  size: number;
  peak: number;
}

export interface Concord {
  ev: number;
  start: number;
  seat: number;
  members: number[];
  trust: number;
  next: number;
  held: number;
}

export interface Era {
  type: EraType;
  civs: number[];
  start: number;
  n: number;
}

export interface State {
  t: number;
  nextEvent: number;
  owner: Int16Array;
  /** Who holds the system by force of arms right now, or -1. */
  occ: Int16Array;
  /** Which civilization the people here feel they belong to. */
  core: Int16Array;
  faith: Int16Array;
  pop: Float64Array;
  dev: Float64Array;
  unrest: Float64Array;
  integ: Float64Array;
  ruin: Float64Array;
  hops: Int16Array;
  sick: Int16Array;
  immune: Int32Array;
  /** Event through which the current owner got the system. */
  took: Int32Array;
  dug: Uint8Array;
  name: string[];
  gates: [number, number][];
  civs: Civ[];
  live: number[];
  rels: Map<number, Rel>;
  wars: War[];
  faiths: Faith[];
  works: Work[];
  plague: Plague | null;
  plagues: number;
  blight: Blight | null;
  blightEnd: number;
  blights: number;
  concord: Concord | null;
  concords: number;
  greatWar: number;
  topTech: number;
  era: Era;
  eraNext: EraType;
  eraNextCivs: number[];
  eraVotes: number;
  eraCounts: Partial<Record<EraType, number>>;
  devPeak: number;
}

export type EventKind =
  | 'arise' | 'spread' | 'contact' | 'ally' | 'unally' | 'incident' | 'war' | 'join' | 'take' | 'capital' | 'peace' | 'annex'
  | 'secede' | 'restore' | 'defect' | 'civil' | 'reunify' | 'shatter' | 'revolt' | 'ruler' | 'succession' | 'golden' | 'goldenEnd'
  | 'workStart' | 'work' | 'workLost' | 'prophet' | 'adopt' | 'schism' | 'plague' | 'plagueEnd' | 'dig' | 'awaken' | 'concord'
  | 'resolution' | 'concordEnd' | 'blight' | 'blightFall' | 'blightEnd' | 'crash' | 'dark' | 'hegemon' | 'union' | 'first' | 'era' | 'act' | 'fall';

export interface Ev {
  id: number;
  t: number;
  kind: EventKind;
  /** 0 bookkeeping … 5 changes the galaxy. */
  imp: number;
  sys: number;
  civs: number[];
  /** Government and name form of each civ when this happened, e.g. `crown1`. */
  forms: string[];
  because: number[];
  p: Record<string, string | number>;
}

export const ACTS = ['golden', 'tech', 'peace', 'feud', 'revolt', 'nova', 'death', 'seed', 'awaken', 'blight'] as const;
export type ActType = (typeof ACTS)[number];
/** Something the observer did, and when. A timeline is a seed plus a list of these. */
export interface Act {
  t: number;
  type: ActType;
  civ: number;
  sys: number;
}

export interface World {
  settings: Settings;
  seed: number;
  galaxy: Galaxy;
}

export const relKey = (a: number, b: number): number => (a < b ? a * 8192 + b : b * 8192 + a);

export const cloneState = (s: State): State => ({
  ...s,
  owner: s.owner.slice(),
  occ: s.occ.slice(),
  core: s.core.slice(),
  faith: s.faith.slice(),
  pop: s.pop.slice(),
  dev: s.dev.slice(),
  unrest: s.unrest.slice(),
  integ: s.integ.slice(),
  ruin: s.ruin.slice(),
  hops: s.hops.slice(),
  sick: s.sick.slice(),
  immune: s.immune.slice(),
  took: s.took.slice(),
  dug: s.dug.slice(),
  name: s.name.slice(),
  gates: s.gates.map((g) => [g[0], g[1]]),
  // The dead no longer change, so timelines can share them.
  civs: s.civs.map((c) => (c.died >= 0 ? c : { ...c, ethos: { ...c.ethos }, ruler: { ...c.ruler }, woe: { ...c.woe }, boon: { ...c.boon }, allies: c.allies.slice() })),
  live: s.live.slice(),
  rels: new Map([...s.rels].map(([k, r]) => [k, { ...r }])),
  wars: s.wars.map((w) => ({ ...w, sa: w.sa.slice(), sb: w.sb.slice() })),
  faiths: s.faiths.slice(),
  works: s.works.map((w) => ({ ...w })),
  plague: s.plague && { ...s.plague },
  blight: s.blight && { ...s.blight },
  concord: s.concord && { ...s.concord, members: s.concord.members.slice() },
  era: { ...s.era, civs: s.era.civs.slice() },
  eraNextCivs: s.eraNextCivs.slice(),
  eraCounts: { ...s.eraCounts },
});
