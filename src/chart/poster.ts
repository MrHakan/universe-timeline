import { emblemOf, paintEmblem } from '../lore/emblem';
import type { Timeline } from '../sim/timeline';
import { TPY, YEAR0, type Ev } from '../sim/types';
import { plain, type Source } from '../text/piece';
import type { Tongue } from '../text/tongue';
import { BODY, displayFont, fitWidth, measure } from '../view/lettering';
import { DEEP, GROUND, INKDARK, inkOf, mixHex, PAPER, SIGNAL, WAR } from '../view/palette';
import { isBlight, makeBands, spaced, trace } from './bands';

export const POSTER_W = 1600;
const LEFT = 92;
const RIGHT = 74;
const TOP = 330;
const FOOT = 90;

export interface PosterMap {
  height: number;
  /** Tick at a height on the poster. */
  tick(y: number): number;
  y(tick: number): number;
}

export const posterMap = (t: Timeline): PosterMap => {
  const years = Math.max(60, t.head / TPY);
  const per = Math.max(1.6, Math.min(5.2, 6600 / years));
  const body = years * per;
  return { height: Math.round(TOP + body + FOOT), tick: (y) => Math.round(((y - TOP) / per) * TPY), y: (q) => TOP + (q / TPY) * per };
};

/** The wall chart: time runs down, and every band carries its own story in its own ink. */
export const drawPoster = (canvas: HTMLCanvasElement, t: Timeline, l: Tongue, src: Source, scale: number): void => {
  const m = posterMap(t);
  canvas.width = Math.round(POSTER_W * scale);
  canvas.height = Math.round(m.height * scale);
  const c = canvas.getContext('2d')!;
  c.setTransform(scale, 0, 0, scale, 0, 0);
  const W = POSTER_W - LEFT - RIGHT;
  c.fillStyle = GROUND;
  c.fillRect(0, 0, POSTER_W, m.height);
  c.textBaseline = 'middle';

  // Title: one line, set as wide as the sheet.
  const title = l.ui.posterTitle.toLocaleUpperCase(l.locale);
  const inner = POSTER_W - 2 * 60;
  const f = fitWidth(title, inner / 92, 800);
  const size = Math.min(150, inner / measure(title, f.width, 800));
  c.fillStyle = PAPER;
  c.font = displayFont(size, f.width, 800);
  c.textAlign = 'center';
  c.fillText(title, POSTER_W / 2, 118);
  c.font = `500 27px ${BODY}`;
  c.fillStyle = '#c3cdf6';
  c.fillText(l.ui.posterSub(t.world.settings.seed), POSTER_W / 2, 214);
  c.font = `400 22px ${BODY}`;
  c.fillText(l.ui.posterHint, POSTER_W / 2, 250);

  const b = makeBands(t, t.head, 1400);
  const X = (v: number) => LEFT + v * W;
  c.fillStyle = DEEP;
  c.fillRect(LEFT, TOP, W, m.y(t.head) - TOP);
  c.lineJoin = 'round';
  for (const id of b.order) {
    trace(c, b, id, (i, v) => [X(v), m.y(b.t[i]!)]);
    c.fillStyle = inkOf(t.now.civs[id]);
    c.fill();
    c.strokeStyle = INKDARK;
    c.lineWidth = 1.4;
    c.stroke();
  }

  // Years
  const total = t.head / TPY;
  for (let y = 0; y <= total; y += 25) {
    const yy = m.y(y * TPY);
    const long = y % 100 === 0;
    c.strokeStyle = 'rgba(16,23,63,.28)';
    c.lineWidth = long ? 1.2 : 0.6;
    c.beginPath();
    c.moveTo(LEFT, yy);
    c.lineTo(LEFT + W, yy);
    c.stroke();
    if (long || y % 50 === 0) {
      c.textAlign = 'right';
      c.fillStyle = long ? PAPER : '#a9b7f2';
      c.font = long ? displayFont(25, 'condensed', 700) : `500 18px ${BODY}`;
      c.fillText(String(YEAR0 + y), LEFT - 12, yy);
    }
  }

  // Eras, written up the right-hand margin.
  const eras = t.log.filter((e) => e.kind === 'era');
  eras.forEach((e, i) => {
    const y0 = m.y(e.t);
    const y1 = i + 1 < eras.length ? m.y(eras[i + 1]!.t) : m.y(t.head);
    c.fillStyle = i % 2 ? mixHex(GROUND, DEEP, 0.55) : mixHex(GROUND, DEEP, 0.15);
    c.fillRect(LEFT + W + 8, y0, RIGHT - 24, y1 - y0);
    const name = l.era(e.p.type as never, e.civs.map((x) => src.civ(x)), Number(e.p.n));
    c.save();
    c.translate(LEFT + W + 8 + (RIGHT - 24) / 2, (y0 + y1) / 2);
    c.rotate(Math.PI / 2);
    c.textAlign = 'center';
    c.fillStyle = PAPER;
    let s = 24;
    c.font = `500 ${s}px ${BODY}`;
    const w = c.measureText(name).width;
    if (w > y1 - y0 - 12) s *= (y1 - y0 - 12) / w;
    if (s > 11) {
      c.font = `500 ${s}px ${BODY}`;
      c.fillText(name, 0, 1);
    }
    c.restore();
  });

  // What each band has room to say.
  const taken = new Map<number, [number, number][]>();
  const clear = (id: number, y0: number, y1: number) => !(taken.get(id) ?? []).some(([a, z]) => y1 > a && y0 < z);
  const claim = (id: number, y0: number, y1: number) => {
    const list = taken.get(id) ?? [];
    list.push([y0, y1]);
    taken.set(id, list);
  };
  /** The strip of a band that stays open between two heights. */
  const open = (id: number, y0: number, y1: number): [number, number] | null => {
    const r = b.band.get(id);
    if (!r) return null;
    let lo = 0;
    let hi = 1;
    let any = false;
    for (let i = 0; i < r.lo.length; i++) {
      const y = m.y(b.t[r.first + i]!);
      if (y < y0 - 4) continue;
      if (y > y1 + 4) break;
      any = true;
      lo = Math.max(lo, r.lo[i]!);
      hi = Math.min(hi, r.hi[i]!);
    }
    return any && hi > lo ? [X(lo), X(hi)] : null;
  };

  for (const id of b.order) {
    const r = b.band.get(id)!;
    const civ = t.now.civs[id]!;
    const name = l.root(civ).toLocaleUpperCase(l.code === 'tr' && isBlight(civ) ? 'tr' : 'en');
    const y0 = m.y(b.t[r.first]!);
    const y1 = m.y(b.t[r.first + r.lo.length - 1]!);
    const tries: { y: number; w: number; x: number; s: number }[] = [];
    for (let y = y0 + 8; y < y1 - 8; y += 14) {
      let s = 70;
      for (; s >= 13; s *= 0.86) {
        const o = open(id, y - s * 0.55, y + s * 0.55);
        if (!o || y - s * 0.6 < y0 || y + s * 0.6 > y1) continue;
        const room = o[1] - o[0] - 14;
        if (measure(name, 'condensed') * s < room) {
          tries.push({ y, w: room, x: (o[0] + o[1]) / 2, s });
          break;
        }
      }
    }
    tries.sort((a, z) => z.s - a.s || z.w - a.w);
    // A long history gets its name more than once, so it can be followed down the sheet.
    for (const q of tries) {
      if (!clear(id, q.y - 520, q.y + 520) && !clear(id, q.y - q.s, q.y + q.s)) continue;
      if ((taken.get(id) ?? []).some(([a, z]) => Math.abs((a + z) / 2 - q.y) < 560)) continue;
      const fit = fitWidth(name, (q.w * 0.94) / q.s);
      const track = Math.max(0, Math.min(q.s * 0.45, (q.w * 0.86 - fit.w * q.s) / name.length));
      c.font = displayFont(q.s, fit.width);
      c.fillStyle = isBlight(civ) ? PAPER : INKDARK;
      spaced(c, name, q.x, q.y + q.s * 0.04, track);
      claim(id, q.y - q.s * 0.62, q.y + q.s * 0.62);
    }
  }

  // A flag near the founding of every state with room for one.
  for (const id of b.order) {
    const r = b.band.get(id)!;
    const y0 = m.y(b.t[r.first]!);
    for (let y = y0 + 34; y < y0 + 240; y += 9) {
      const o = open(id, y - 23, y + 23);
      if (!o || o[1] - o[0] < 58 || !clear(id, y - 24, y + 24)) continue;
      paintEmblem(c, emblemOf(t.now.civs[id]!), (o[0] + o[1]) / 2, y, 40);
      claim(id, y - 25, y + 25);
      break;
    }
  }

  const told = t.log.filter((e) => e.imp >= 3 && e.kind !== 'act').sort((a, z) => z.imp - a.imp || a.t - z.t);
  c.textAlign = 'center';
  for (const e of told) note(e);
  function note(e: Ev): void {
    const text = plain(l.event(e, src).title);
    for (const id of e.civs.slice(0, 2)) {
      const y = m.y(e.t);
      if (y < TOP + 10 || y > m.y(t.head) - 10) continue;
      const s = e.imp >= 4 ? 17 : 14.5;
      const lh = s * 1.08;
      for (const lines of [1, 2, 3, 4]) {
        const h = lines * lh;
        const o = open(id, y - h / 2, y + h / 2);
        if (!o) break;
        const room = o[1] - o[0] - 12;
        if (room < 74) break;
        c.font = `${e.imp >= 4 ? 700 : 500} ${s}px ${BODY}`;
        const rows = wrap(c, text, room);
        if (rows.length > lines) continue;
        if (!clear(id, y - h / 2 - 2, y + h / 2 + 2)) break;
        c.fillStyle = isBlight(t.now.civs[id]) ? '#ff8a72' : INKDARK;
        rows.forEach((row, i) => c.fillText(row, (o[0] + o[1]) / 2, y - h / 2 + lh * (i + 0.5)));
        claim(id, y - h / 2 - 2, y + h / 2 + 2);
        return;
      }
    }
  }

  // What the observer did, in the margin's own colour.
  for (const e of t.log)
    if (e.kind === 'act') {
      const y = m.y(e.t);
      c.strokeStyle = SIGNAL;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(LEFT, y);
      c.lineTo(LEFT + W, y);
      c.stroke();
      const text = plain(l.event(e, src).title);
      c.font = `700 19px ${BODY}`;
      const w = c.measureText(text).width + 20;
      c.fillStyle = SIGNAL;
      c.fillRect(LEFT + 14, y - 15, w, 30);
      c.fillStyle = INKDARK;
      c.textAlign = 'left';
      c.fillText(text, LEFT + 24, y + 1);
      c.textAlign = 'center';
    }
  c.strokeStyle = WAR;
  c.fillStyle = '#a9b7f2';
  c.font = `400 20px ${BODY}`;
  c.fillText('mrhakan.github.io/universe-timeline', POSTER_W / 2, m.height - 40);
};

const wrap = (c: CanvasRenderingContext2D, text: string, room: number): string[] => {
  const out: string[] = [];
  let row = '';
  for (const w of text.split(' ')) {
    const next = row ? `${row} ${w}` : w;
    if (c.measureText(next).width <= room) row = next;
    else {
      if (!row || c.measureText(w).width > room) return new Array<string>(9).fill('');
      out.push(row);
      row = w;
    }
  }
  if (row) out.push(row);
  return out;
};
