import type { ActType, Civ, EraType, Ev, Trait, WorkType } from '../sim/types';
import type { Temper } from '../sim/galaxy';
import type { Lore } from './lore';
import type { Source, Told } from './piece';

type Pair = [string, string];

export interface Ui {
  title: string; tagline: string;
  chronicle: string; powers: string; timelines: string; dossier: string;
  map: string; core: string; chart: string; mapHint: string; coreHint: string;
  rule: string; faithView: string; wealth: string; unrest: string;
  play: string; pause: string; speed: string; perSecond: (n: number) => string; slower: string; faster: string;
  toNow: string; latest: string; year: string; follow: string; followHint: string;
  major: string; all: string; about: string; earlier: string;
  because: string; ledTo: string; nothingYet: string; noCause: string; thread: string; showThread: string; closeThread: string;
  goTo: string; close: string; back: string;
  founded: string; ended: string; capital: string; ruler: string; since: string; size: string; people: string; fleet: string; tech: string;
  stability: string; vigor: string; vigorHint: string; shareOfPower: string; faith: string; none: string; war: string; allies: string; relations: string; rulers: string; peak: string;
  owner: string; unclaimed: string; feelsLike: string; habitability: string; riches: string; development: string; unrestLabel: string; heldBy: string;
  site: string; siteOpen: string; ruined: string; sick: string; history: string; star: string[]; gone: string;
  intervene: string; interveneNow: string; interveneFork: (y: number) => string;
  acts: Record<ActType, Pair>; cannot: Record<ActType, string>;
  original: string; whatIf: (y: number) => string; forkedFrom: (n: string, y: number) => string; current: string; switchTo: string; remove: string; removed: string; noForks: string;
  compareTitle: (y: number) => string; traced: (n: number) => string; differ: (n: number) => string; tracedNone: string; strongest: string; onlyHere: string; onlyThere: string;
  newGalaxy: string; seed: string; seedHint: string; random: string; stars: string; civs: string; mood: string; moods: Record<Temper, string>; begin: string; beginNote: string;
  share: string; shared: string; shareFail: string; save: string; open: string; saved: string; badFile: string; oldFile: string;
  menu: string; language: string; languageHint: string; help: string;
  posterTitle: string; posterSub: (seed: string) => string; posterSave: string; posterHint: string;
  skip: string; opening: string; copyText: string; copiedText: string; noGl: string;
  helpItems: Pair[]; keys: Pair[];
  scrub: string; bandHint: string;
  level: string; atWarNow: string; peaceNow: string; noWars: string; noAllies: string;
  concordNow: string; livePowers: (n: number) => string; warsNow: (n: number) => string; reset: string;
}

export interface Tongue {
  code: 'en' | 'tr';
  locale: string;
  event(e: Ev, src: Source): Told;
  era(type: EraType, civs: Civ[], n: number): string;
  root(c: Civ): string;
  full(c: Civ): string;
  faith(name: string): string;
  work(w: WorkType): string;
  workDoes(w: WorkType): string;
  trait(x: Trait): string;
  years(n: number): string;
  systems(n: number): string;
  people(billions: number): string;
  lore: Lore;
  ui: Ui;
}
