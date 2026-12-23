import type { Timeline } from '../sim/timeline';
import { TPY, type Civ } from '../sim/types';
import { fitWidth, measure } from '../view/lettering';

/**
 * The shape of the chart: at every sampled year, where each civilization's band begins and ends.
 * Positions run from 0 to 1 across the whole of galactic power.
 */
export interface Bands {
  /** Ticks of the samples. */
  t: number[];
  /** For each civilization that ever held anything: its first sample, and its two edges from there on. */
  band: Map<number, { first: number; lo: number[]; hi: number[] }>;
  order: number[];
}

export const makeBands = (tl: Timeline, upTo: number, most: number): Bands => {
  const all = tl.power;
  let n = all.length;
  while (n > 1 && all[n - 1]!.t > upTo) n--;
  const step = Math.max(1, Math.ceil(n / most));
  const t: number[] = [];
  const band: Bands['band'] = new Map();
  const rank = new Map(tl.order.map((c, i) => [c, i]));
  for (let i = 0; ; i += step) {
    const last = i >= n - 1;
    const at = Math.min(i, n - 1);
    // Average the years this sample stands for, so that short spikes do not flicker as the chart grows.
    const sum = new Map<number, number>();
    const from = Math.max(0, at - Math.ceil(step / 2) - 1);
    const to = Math.min(n - 1, at + Math.ceil(step / 2) + 1);
    let whole = 0;
    for (let k = from; k <= to; k++) {
      const s = all[k]!;
      for (let j = 0; j < s.ids.length; j++) {
        sum.set(s.ids[j]!, (sum.get(s.ids[j]!) ?? 0) + s.share[j]!);
        whole += s.share[j]!;
      }
    }
    const k = t.length;
    t.push(all[at]!.t);
    let y = 0;
    // Bands open and close to a point, so neighbours always touch.
    let before = 0;
    const ids = new Set([...sum.keys()].filter((id) => rank.has(id)));
    for (const [id, b] of band) if (b.first + b.lo.length === k && b.hi[b.hi.length - 1]! > b.lo[b.lo.length - 1]!) ids.add(id);
    for (const id of [...ids].sort((a, b) => rank.get(a)! - rank.get(b)!)) {
      const w = (sum.get(id) ?? 0) / (whole || 1);
      let b = band.get(id);
      if (!b) {
        b = k ? { first: k - 1, lo: [before], hi: [before] } : { first: 0, lo: [], hi: [] };
        band.set(id, b);
      } else if (b.first + b.lo.length === k) before = b.hi[b.hi.length - 1]!;
      while (b.first + b.lo.length < k) {
        const back = b.first + b.lo.length === k - 1 ? before : y;
        b.lo.push(back);
        b.hi.push(back);
      }
      b.lo.push(y);
      b.hi.push((y += w));
    }
    if (last) break;
  }
  return { t, band, order: tl.order.filter((c) => band.has(c)) };
};

export interface Label {
  id: number;
  /** Centre, along time and across the band, in pixels. */
  along: number;
  across: number;
  size: number;
  width: string;
  /** Extra space between letters, in pixels. */
  track: number;
}

/**
 * Find where a name fits best inside its band. Names run along time on the strip and across the band on the poster;
 * both ask the same question with the axes swapped.
 */
export const placeLabels = (
  b: Bands,
  nameOf: (id: number) => string,
  o: { px: (tick: number) => number; span: number; sizes: number[]; every?: number },
): Label[] => {
  const out: Label[] = [];
  for (const [id, v] of b.band) {
    const name = nameOf(id).toLocaleUpperCase('en');
    const n = v.lo.length;
    if (n < 2) continue;
    const xs = v.lo.map((_, i) => o.px(b.t[v.first + i]!));
    let best: Label | null = null;
    for (const size of o.sizes) {
      // Narrow letters first ask for the least room; wider ones are chosen once the room is known.
      const need = measure(name, 'condensed') * size;
      if (need > xs[n - 1]! - xs[0]!) continue;
      let score = -1;
      for (let i = 0; i < n; i++) {
        const x0 = xs[i]!;
        if (x0 + need > xs[n - 1]!) break;
        let lo = 0;
        let hi = 1;
        let j = i;
        for (; j < n && xs[j]! <= x0 + need; j++) {
          lo = Math.max(lo, v.lo[j]!);
          hi = Math.min(hi, v.hi[j]!);
          if ((hi - lo) * o.span < size * 0.98) break;
        }
        if ((hi - lo) * o.span < size * 0.98) continue;
        // How much further could it run at this size?
        let k = j;
        let l2 = lo;
        let h2 = hi;
        for (; k < n; k++) {
          const a = Math.max(l2, v.lo[k]!);
          const c = Math.min(h2, v.hi[k]!);
          if ((c - a) * o.span < size * 0.98) break;
          l2 = a;
          h2 = c;
        }
        const room = Math.min(xs[Math.min(k, n - 1)]! - x0, size * name.length * 2.2);
        const s = room / need + (h2 - l2) * 0.5;
        if (s > score) {
          score = s;
          const f = fitWidth(name, (room * 0.86) / size);
          const track = Math.max(0, Math.min(size * 0.5, (room * 0.8 - f.w * size) / name.length));
          best = { id, along: x0 + room / 2, across: ((l2 + h2) / 2) * o.span, size, width: f.width, track };
        }
      }
      if (best) break;
    }
    if (best) out.push(best);
  }
  return out;
};

/** Trace a band as a closed outline. `at` turns (time, position) into canvas coordinates. */
export const trace = (c: CanvasRenderingContext2D, b: Bands, id: number, at: (i: number, v: number) => [number, number]): void => {
  const v = b.band.get(id)!;
  const n = v.lo.length;
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const [x, y] = at(v.first + i, v.lo[i]!);
    if (i) c.lineTo(x, y);
    else c.moveTo(x, y);
  }
  for (let i = n - 1; i >= 0; i--) {
    const [x, y] = at(v.first + i, v.hi[i]!);
    c.lineTo(x, y);
  }
  c.closePath();
};

export const spaced = (c: CanvasRenderingContext2D, text: string, x: number, y: number, track: number): void => {
  let w = 0;
  const each = [...text].map((ch) => {
    const m = c.measureText(ch).width;
    w += m + track;
    return m;
  });
  let at = x - (w - track) / 2;
  const old = c.textAlign;
  c.textAlign = 'left';
  [...text].forEach((ch, i) => {
    c.fillText(ch, at, y);
    at += each[i]! + track;
  });
  c.textAlign = old;
};

export const isBlight = (c: Civ | undefined): boolean => c?.origin === 'blight';
export const years = (ticks: number): number => ticks / TPY;
