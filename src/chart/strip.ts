import type { Timeline } from '../sim/timeline';
import { TPY, YEAR0, type EraType } from '../sim/types';
import { BODY, displayFont } from '../view/lettering';
import { DEEP, GROUND, INKDARK, inkOf, mixHex, PAPER, SIGNAL, WAR } from '../view/palette';
import { isBlight, makeBands, placeLabels, spaced, trace, type Bands, type Label } from './bands';

export interface StripLook {
  nameOf(id: number): string;
  eraName(type: EraType, civs: number[], n: number): string;
  civ: number;
}

export const ERA_ROW = 22;
export const YEAR_ROW = 18;

/** The strip along the bottom: all of history at a glance, and the handle for moving through it. */
export class Strip {
  private readonly c: CanvasRenderingContext2D;
  private bands: Bands | null = null;
  private labels: Label[] = [];
  private labelAt = 0;
  private key = '';
  w = 1;
  h = 1;
  head = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.c = canvas.getContext('2d')!;
  }

  resize(w: number, h: number): void {
    const r = Math.min(2, window.devicePixelRatio || 1);
    this.w = w;
    this.h = h;
    this.canvas.width = Math.round(w * r);
    this.canvas.height = Math.round(h * r);
    this.c.setTransform(r, 0, 0, r, 0, 0);
    this.key = '';
  }

  x(tick: number): number {
    return (tick / this.head) * this.w;
  }
  tick(x: number): number {
    return Math.round((Math.max(0, Math.min(this.w, x)) / this.w) * this.head);
  }

  draw(t: Timeline, look: StripLook, force = false): void {
    // A minimum span keeps the first years from being stretched across the screen.
    const head = Math.max(t.head, 60 * TPY);
    const key = `${t.id}|${t.head}|${look.civ}|${this.w}x${this.h}`;
    if (key === this.key && !force) return;
    const grown = head !== this.head;
    this.key = key;
    this.head = head;
    const c = this.c;
    const top = ERA_ROW;
    const span = this.h - ERA_ROW - YEAR_ROW;
    this.bands = makeBands(t, t.head, Math.max(60, Math.floor(this.w / 2.2)));
    const b = this.bands;
    const now = performance.now();
    if (force || !grown || now - this.labelAt > 350) {
      this.labels = placeLabels(b, look.nameOf, { px: (q) => this.x(q), span, sizes: [46, 38, 31, 26, 22, 18, 15, 13, 11, 9.5] });
      this.labelAt = now;
    }
    c.clearRect(0, 0, this.w, this.h);
    c.fillStyle = DEEP;
    c.fillRect(0, 0, this.w, this.h);
    c.fillStyle = mixHex(GROUND, DEEP, 0.4);
    c.fillRect(0, top, this.w, span);
    c.lineJoin = 'round';
    for (const id of b.order) {
      const civ = t.now.civs[id]!;
      const dim = look.civ >= 0 && look.civ !== id;
      trace(c, b, id, (i, v) => [this.x(b.t[i]!), top + v * span]);
      c.fillStyle = dim ? mixHex(inkOf(civ), GROUND, 0.68) : inkOf(civ);
      c.fill();
      c.strokeStyle = INKDARK;
      c.lineWidth = 0.8;
      c.stroke();
    }
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    for (const l of this.labels) {
      if (l.along > this.w) continue;
      c.font = displayFont(l.size * 0.94, l.width);
      c.fillStyle = isBlight(t.now.civs[l.id]) ? PAPER : INKDARK;
      c.globalAlpha = look.civ >= 0 && look.civ !== l.id ? 0.4 : 0.92;
      spaced(c, look.nameOf(l.id).toLocaleUpperCase('en'), l.along, top + l.across + l.size * 0.04, l.track);
    }
    c.globalAlpha = 1;
    this.drawEras(t, look);
    this.drawYears(span);
  }

  private drawEras(t: Timeline, look: StripLook): void {
    const c = this.c;
    const eras = t.log.filter((e) => e.kind === 'era');
    c.font = `500 13px ${BODY}`;
    c.textAlign = 'left';
    eras.forEach((e, i) => {
      const x0 = this.x(e.t);
      const x1 = i + 1 < eras.length ? this.x(eras[i + 1]!.t) : this.x(t.head);
      c.fillStyle = i % 2 ? mixHex(DEEP, GROUND, 0.75) : mixHex(DEEP, GROUND, 0.35);
      c.fillRect(x0, 0, x1 - x0, ERA_ROW - 1);
      const name = look.eraName(e.p.type as EraType, e.civs, Number(e.p.n));
      const room = x1 - x0 - 12;
      if (room < 26) return;
      let text = name;
      if (c.measureText(text).width > room) {
        while (text.length > 3 && c.measureText(`${text}…`).width > room) text = text.slice(0, -1);
        text = text.length > 3 ? `${text.trimEnd()}…` : '';
      }
      c.fillStyle = '#c3cdf6';
      c.fillText(text, x0 + 6, ERA_ROW / 2 + 0.5);
    });
    // Notches where the galaxy changed course.
    for (const e of t.log) {
      if (e.imp < 5) continue;
      c.fillStyle = e.kind === 'war' || e.kind === 'blight' || e.kind === 'shatter' ? WAR : PAPER;
      c.fillRect(this.x(e.t) - 0.75, ERA_ROW - 5, 1.5, 5);
    }
    if (t.forkOf) {
      const x = this.x(t.forkAt);
      c.strokeStyle = SIGNAL;
      c.lineWidth = 1.5;
      c.setLineDash([4, 3]);
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, this.h - YEAR_ROW);
      c.stroke();
      c.setLineDash([]);
    }
  }

  private drawYears(span: number): void {
    const c = this.c;
    const total = this.head / TPY;
    const step = [10, 20, 50, 100, 200, 500, 1000, 2000].find((s) => (s / total) * this.w > 62) ?? 5000;
    c.font = `500 12.5px ${BODY}`;
    c.textAlign = 'center';
    c.fillStyle = '#a9b7f2';
    c.strokeStyle = 'rgba(16,23,63,.22)';
    c.lineWidth = 1;
    for (let y = step; y < total; y += step) {
      const x = Math.round((y / total) * this.w) + 0.5;
      c.beginPath();
      c.moveTo(x, ERA_ROW);
      c.lineTo(x, ERA_ROW + span);
      c.stroke();
      if (x > 20 && x < this.w - 20) c.fillText(String(YEAR0 + y), x, this.h - YEAR_ROW / 2 + 0.5);
    }
  }

  /** Whose band is at this point? */
  hit(x: number, y: number): number {
    const b = this.bands;
    if (!b) return -1;
    const v = (y - ERA_ROW) / (this.h - ERA_ROW - YEAR_ROW);
    if (v < 0 || v > 1) return -1;
    const q = (x / this.w) * this.head;
    let i = 0;
    while (i < b.t.length - 1 && b.t[i + 1]! <= q) i++;
    for (const [id, r] of b.band) {
      const k = i - r.first;
      if (k >= 0 && k < r.lo.length && v >= r.lo[k]! && v < r.hi[k]!) return id;
    }
    return -1;
  }
}
