import type { Civ, Ev } from '../sim/types';

/** Running text with live names in it: a name knows what it refers to, so the page can colour and link it. */
export type Piece = string | { k: 'civ' | 'sys' | 'faith'; id: number; text: string };
export type Text = Piece[];

export const t = (s: TemplateStringsArray, ...v: (Piece | Text | number)[]): Text => {
  const out: Text = [];
  const push = (p: Piece) => {
    const last = out[out.length - 1];
    if (typeof p === 'string' && typeof last === 'string') out[out.length - 1] = last + p;
    else if (p !== '') out.push(p);
  };
  s.forEach((x, i) => {
    push(x);
    const y = v[i];
    if (y === undefined) return;
    if (Array.isArray(y)) y.forEach(push);
    else push(typeof y === 'number' ? String(y) : y);
  });
  return out;
};

export const plain = (x: Text): string => x.map((p) => (typeof p === 'string' ? p : p.text)).join('');

/** What the writers need to know about a history to put an event into words. */
export interface Source {
  civ(id: number): Civ;
  /** Current name of a star, or its catalogue number. */
  star(i: number): string;
  /** Which faith goes by this name, or -1. */
  faith(name: string): number;
  log: Ev[];
}

export interface Told {
  title: Text;
  body: Text;
}

/** Sentences are assembled from optional parts; drop the space the last one left behind. */
export const trim = (x: Told): Told => {
  const last = x.body[x.body.length - 1];
  if (typeof last === 'string') x.body[x.body.length - 1] = last.trimEnd();
  return x;
};
