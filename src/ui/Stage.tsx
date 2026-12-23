import { batch, effect, useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { Strip } from '../chart/strip';
import { TPY, yearOf, type EraType } from '../sim/types';
import { planetsOf, worldNames, type Level } from '../lore/planets';
import { galaxyName, GALAXIES } from '../sim/universe';
import type { WorkType } from '../sim/types';
import { GalaxyView, type Named, type Pick } from '../view/galaxy-view';
import { forgetMeasures } from '../view/lettering';
import { Rich, Swatch } from './bits';
import {
  active, caption, choose, chosen, clear, cosmos, current, enter, focus, focusFaith, follow, galaxyNameOf, inside, L, layer, modal, noGl, opening, overlay, planet, playing, remember, seek, slow, sourceOf, speed, SPEEDS, state, still, tick, tracing, view, year,
} from './store';

/** The one 3D view and the one strip. They live as long as the page, outside the component tree's updates. */
let galaxy: GalaxyView | null = null;
let strip: Strip | null = null;
export const theView = (): GalaxyView | null => galaxy;

const OPENING_TICKS = 600 * TPY;
const OPENING_MS = 11000;
let openedFor = 0;

/** Point everything at a moment and reset the opening's clock. */
export const openStage = (at: number): void => {
  openedFor = 0;
  lastCaption = -1e9;
  caption.value = null;
  seek(at);
  requestAnimationFrame(room);
  galaxy?.home();
  galaxy?.preset(view.value, 0);
};

/** Leave room for the year: beside the galaxy on wide screens, above it on phones. */
const room = (): void => {
  const w = galaxy?.width ?? 0;
  const side = view.value === 'core' || tracing.value >= 0 || opening.value;
  galaxy?.setInsets({ left: w > 900 ? (side ? 250 : 130) : w > 600 ? 90 : 56, right: w > 900 && side ? 20 : 0, top: w > 900 ? 0 : w > 600 ? 40 : 34, bottom: 0 });
};
export const makeRoom = room;

export const skipOpening = (): void => {
  if (!opening.value) return;
  const t = active.value;
  t.advance(OPENING_TICKS);
  seek(OPENING_TICKS);
  opening.value = false;
  room();
  galaxy?.preset(view.value, 1400);
  playing.value = true;
  remember();
};

export function Stage(): JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const tip = useSignal<Pick | null>(null);

  useEffect(() => {
    try {
      galaxy = new GalaxyView(host.current!, names.current!, {
        pick(p) {
          if (opening.value) return skipOpening();
          if (!p) return clear();
          const t = active.value;
          const s = t.stateAt(p.tick);
          const o = s.owner[p.star]!;
          if (p.tick < tick.value - 2) {
            // A point on the side of the body is a place and a time: go there.
            playing.value = false;
            seek(p.tick);
            if (o >= 0) choose({ k: 'civ', id: o });
            remember();
          } else if (o >= 0 && !galaxy!.near) {
            const f = s.faith[p.star]!;
            if (overlay.value === 'faith' && f >= 0) choose({ k: 'faith', id: f });
            else choose({ k: 'civ', id: o });
          }
          else if (current.value?.k === 'sys' && current.value.id === p.star) galaxy!.enterSystem(p.star);
          else choose({ k: 'sys', id: p.star });
        },
        hover(p) {
          tip.value = p;
          host.current!.style.cursor = p ? 'pointer' : '';
        },
        user() {
          follow.value = false;
          if (opening.value) skipOpening();
        },
        depth(d, star) {
          batch(() => {
            layer.value = d;
            inside.value = d === 'system' ? star : -1;
            planet.value = -1;
            if (d === 'system') choose({ k: 'sys', id: star });
            if (d === 'universe') clear();
          });
          tip.value = null;
        },
        planet(k) {
          planet.value = k;
          if (k >= 0) choose({ k: 'sys', id: inside.value });
        },
        galaxy: enter,
      });
      if (import.meta.env.DEV) (window as unknown as { galaxy: GalaxyView }).galaxy = galaxy;
      galaxy.still = still;
    } catch {
      noGl.value = true;
    }
    const fit = () => {
      galaxy?.resize();
      room();
      if (!opening.value && !chosen.value.length && layer.value === 'galaxy') galaxy?.preset(view.value, 0);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(host.current!);
    const stop = run();
    const look = effect(() => galaxy?.focusPlanet(planet.value));
    return () => {
      stop();
      look();
      ro.disconnect();
      galaxy?.dispose();
      galaxy = null;
    };
  }, []);

  return (
    <div class="stage">
      <div class="canvas" ref={host} />
      <div class="layer" ref={names} aria-hidden="true" />
      <Heading />
      <Caption />
      <Tip at={tip.value} />
      {noGl.value && <p class="nogl">{L.value.ui.noGl}</p>}
      {opening.value && (
        <button type="button" class="skip" onClick={skipOpening}>
          {L.value.ui.skip}
        </button>
      )}
    </div>
  );
}

/** Where and when we are. */
function Heading(): JSX.Element {
  const l = L.value;
  const { s } = state.value;
  const t = active.value;
  return (
    <header class="heading">
      <h1>{l.ui.title}</h1>
      <Where />
      <p class="year" aria-live="off">{year.value}</p>
      {layer.value === 'universe' ? (
        <p class="era">{l.lore.ui.galaxies(GALAXIES)}</p>
      ) : layer.value === 'system' ? (
        <Here star={inside.value} />
      ) : (
        <>
          <p class="era">{l.era(s.era.type, s.era.civs.map((i) => t.now.civs[i]!), s.era.n)}</p>
          <p class="status">
            {l.ui.livePowers(s.live.length)}, {l.ui.warsNow(s.wars.length)}
          </p>
        </>
      )}
      {t.forkOf && <p class="fork">{l.ui.whatIf(yearOf(t.forkAt))}</p>}
    </header>
  );
}

const starName = (star: number): string => state.value.s.name[star] || active.value.world.galaxy.stars[star]!.code;
const namesIn = (star: number): string[] => worldNames(planetsOf(active.value.world.seed, star, active.value.world.galaxy.stars[star]!), starName(star));

/** The way from the whole universe down to here. Every step but the last leads back out. */
function Where(): JSX.Element | null {
  const l = L.value;
  if (noGl.value || opening.value) return null;
  const at = layer.value;
  const k = planet.value;
  const steps: { text: string; go?: () => void }[] = [{ text: l.lore.ui.universe, go: at === 'universe' ? undefined : toUniverse }];
  if (at !== 'universe') steps.push({ text: galaxyNameOf(active.value), go: at === 'galaxy' ? undefined : leaveSystem });
  if (at === 'system') {
    steps.push({ text: starName(inside.value), go: k < 0 ? undefined : () => (planet.value = -1) });
    if (k >= 0) steps.push({ text: namesIn(inside.value)[k] || l.lore.planets.belt });
  }
  return (
    <nav class="where" aria-label={l.lore.ui.where}>
      {steps.map((s, i) => (s.go ? <button key={i} type="button" onClick={s.go}>{s.text}</button> : <span key={i} aria-current="location">{s.text}</span>))}
    </nav>
  );
}

function Here({ star }: { star: number }): JSX.Element {
  const l = L.value;
  const { s } = state.value;
  const o = s.owner[star]!;
  const c = o >= 0 ? s.civs[o]! : null;
  return (
    <>
      <p class="era">{planet.value >= 0 ? namesIn(star)[planet.value] || l.lore.planets.belt : starName(star)}</p>
      <p class="status">{c ? (c.origin === 'blight' ? l.lore.ui.overrun : `${l.root(c)}, ${l.people(s.pop[star]!)}`) : l.ui.unclaimed}</p>
    </>
  );
}

function Caption(): JSX.Element | null {
  const c = caption.value;
  const open = current.value;
  if (!c || tracing.value >= 0 || (open?.k === 'ev' && open.id === c.e.id)) return null;
  const t = active.value;
  if (t.log[c.e.id] !== c.e || layer.value === 'universe' || (layer.value === 'system' && c.e.sys !== inside.value)) return null;
  const told = L.value.event(c.e, sourceOf(t));
  return (
    <button type="button" class={`caption imp${c.e.imp}`} key={c.n} onClick={() => choose({ k: 'ev', id: c.e.id })}>
      <span class="when">{yearOf(c.e.t)}</span>
      <strong>
        <Rich text={told.title} />
      </strong>
      <span class="what">
        <Rich text={told.body} />
      </span>
    </button>
  );
}

function Tip({ at }: { at: Pick | null }): JSX.Element | null {
  if (!at || opening.value || layer.value !== 'galaxy') return null;
  const t = active.value;
  const s = t.stateAt(at.tick);
  const o = s.owner[at.star]!;
  const c = o >= 0 ? t.now.civs[o] : undefined;
  const name = s.name[at.star] || t.world.galaxy.stars[at.star]!.code;
  const past = at.tick < slow.value - 2;
  const f = overlay.value === 'faith' ? s.faith[at.star]! : -1;
  return (
    <div class="tip" style={{ transform: `translate(${at.x}px,${at.y}px)` }} aria-hidden="true">
      {c && f < 0 && <Swatch civ={c} />}
      <b>{f >= 0 ? L.value.faith(t.now.faiths[f]!.name) : c ? L.value.root(c) : L.value.ui.unclaimed}</b>
      <span>{past ? `${name}, ${yearOf(at.tick)}` : name}</span>
    </div>
  );
}

// ------------------------------------------------------------------ time

let lastCaption = -1e9;
let lastMove = -1e9;
let roaming = false;

/** Announce what happened between two moments. */
const news = (from: number, to: number, now: number): void => {
  const t = active.peek();
  const k = speed.peek();
  let best = null;
  let rings = 0;
  const floor = k === 0 ? 1 : k === 1 ? 3 : 4;
  for (let i = t.after(from); i < t.log.length; i++) {
    const e = t.log[i]!;
    if (e.t > to) break;
    if (e.imp >= floor && rings < 3) {
      galaxy?.ping(e);
      rings++;
    }
    if (e.imp >= 3 && (!best || e.imp > best.imp)) best = e;
  }
  const quiet = now - lastCaption;
  if (best && (best.imp >= 5 ? quiet > 1400 : best.imp >= 4 ? quiet > (k > 1 ? 2400 : 3200) : quiet > (k > 1 ? 7000 : 4800))) {
    lastCaption = now;
    caption.value = { e: best, n: (caption.peek()?.n ?? 0) + 1 };
    if (follow.peek() && layer.peek() === 'galaxy' && best.sys >= 0 && galaxy && now - lastMove > 3600) {
      lastMove = now;
      roaming = true;
      galaxy.look(best.sys, best.imp >= 5 ? 210 : 130, 1500);
    }
  } else if (roaming && follow.peek() && layer.peek() === 'galaxy' && now - lastMove > 8000) {
    roaming = false;
    galaxy?.preset(view.peek(), 1800);
  }
};

const run = (): (() => void) => {
  let id = 0;
  let last = performance.now();
  let acc = 0;
  let slowAt = 0;
  let stripAt = 0;
  const frame = (now: number): void => {
    id = requestAnimationFrame(frame);
    const ms = Math.min(120, now - last);
    last = now;
    const t = active.peek();
    if (opening.peek()) {
      openedFor += ms;
      const k = Math.min(1, openedFor / OPENING_MS);
      // Slow at first, while there is little to see and every colony counts; slow again at the end.
      const to = Math.round(OPENING_TICKS * (k * k * (3 - 2 * k)));
      t.advance(to, 24);
      tick.value = t.head;
      galaxy?.overture(k);
      if (k >= 1 && t.head >= OPENING_TICKS) {
        opening.value = false;
        room();
        galaxy?.preset(view.peek(), 2600);
        playing.value = true;
        remember();
      }
    } else if (playing.peek()) {
      acc += (ms / 1000) * SPEEDS[speed.peek()]! * TPY;
      const n = Math.floor(acc);
      acc -= n;
      if (n) {
        const from = tick.peek();
        const to = from + n;
        if (to > t.head) t.advance(to, 14);
        tick.value = Math.min(to, t.head);
        news(from, tick.peek(), now);
      }
    }
    if ((playing.peek() || opening.peek()) && now - slowAt > 140) {
      slowAt = now;
      slow.value = tick.peek();
    }
    const at = tick.peek();
    const l = L.peek();
    if (galaxy) {
      galaxy.load(t);
      galaxy.show({ timeline: t, tick: at, state: t.stateAt(at), overlay: overlay.peek(), civ: focus.peek(), faith: focusFaith.peek(), star: current.peek()?.k === 'sys' ? current.peek()!.id : -1, playing: playing.peek() || opening.peek(), nameOf: nameOf(l), planet: planet.peek(), cosmos: cosmos.peek(), worldName, workName: (w) => L.peek().work(w as WorkType), galaxyName: galaxyLabel });
      galaxy.frame(ms);
    }
    if (strip && now - stripAt > (opening.peek() ? 50 : 90)) {
      stripAt = now;
      drawStrip();
    }
  };
  id = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(id);
};

const byLang = new WeakMap<object, (c: number) => string>();
const nameOf = (l: { root(c: never): string }): ((c: number) => string) => {
  let f = byLang.get(l);
  if (!f) byLang.set(l, (f = (c) => l.root(active.peek().now.civs[c]! as never)));
  return f;
};

const worldKey = { key: '', out: [] as Named[] };
/** What to write under a world. Asked for on every frame, so remembered until something changes. */
const worldName = (star: number, k: number, level: Level): Named => {
  const t = active.peek();
  const l = L.peek();
  const s = t.stateAt(tick.peek());
  const base = s.name[star] || t.world.galaxy.stars[star]!.code;
  const key = `${t.world.seed}|${star}|${base}|${l.code}`;
  if (worldKey.key !== key) {
    worldKey.key = key;
    const ps = planetsOf(t.world.seed, star, t.world.galaxy.stars[star]!);
    const names = worldNames(ps, base);
    worldKey.out = ps.flatMap((p, i) => l.lore.levels.map((x, n) => ({ title: names[i] || l.lore.planets[p.type], sub: n ? (p.type === 'belt' ? (l.lore.ui.mines[n] ?? x) : x) : names[i] ? l.lore.planets[p.type] : '' })));
  }
  return worldKey.out[k * L.peek().lore.levels.length + level] ?? { title: '', sub: '' };
};

const labels: { key: string; text: Named }[] = [];
const galaxyLabel = (k: number): Named => {
  const l = L.peek();
  const t = cosmos.peek().lines[k];
  const y = t ? Math.floor(Math.min(tick.peek(), t.head) / TPY) : -1;
  const known = !!t && t.head >= tick.peek();
  const key = `${t?.world.seed}|${t?.id}|${y}|${known}|${l.code}`;
  if (labels[k]?.key !== key) {
    const p = t?.power[y];
    labels[k] = { key, text: { title: galaxyName(cosmos.peek().settings[k]!.seed), sub: !known ? '…' : p?.ids.length ? l.ui.livePowers(p.ids.length) : l.lore.ui.empty } };
  }
  return labels[k]!.text;
};

let stripLang = '';
export const drawStrip = (force = false): void => {
  if (!strip) return;
  const t = active.peek();
  const l = L.peek();
  const fresh = l.code !== stripLang;
  stripLang = l.code;
  strip.draw(t, { nameOf: nameOf(l), eraName: (type: EraType, civs, n) => l.era(type, civs.map((i) => t.now.civs[i]!), n), civ: focus.peek() }, force || fresh);
};
export const setStrip = (s: Strip | null): void => {
  strip = s;
};
export const theStrip = (): Strip | null => strip;

/** Type is part of the drawing, so start again once the real letters have arrived. */
export const lettersReady = (): void => {
  forgetMeasures();
  drawStrip(true);
  galaxy?.stir();
};

export const toUniverse = (): void => {
  if (opening.value) skipOpening();
  tracing.value = -1;
  galaxy?.toUniverse();
};
export const leaveSystem = (): void => galaxy?.leaveSystem();
export const visit = (star: number, k = -1): void => galaxy?.enterSystem(star, k);
export const visitGalaxy = (k: number): void => galaxy?.enterGalaxy(k);

export const showView = (v: 'map' | 'core'): void => {
  view.value = v;
  follow.value = false;
  room();
  galaxy?.preset(v);
};

// ------------------------------------------------------------------ keys

export const onKey = (e: KeyboardEvent): void => {
  const el = e.target as HTMLElement;
  if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
  if (e.key === 'Escape') {
    if (modal.value) modal.value = null;
    else if (opening.value) skipOpening();
    else if (tracing.value >= 0) tracing.value = -1;
    else if (planet.value >= 0) planet.value = -1;
    else if (layer.value === 'system') leaveSystem();
    else clear();
    return;
  }
  if (modal.value) return;
  const step = (n: number) => {
    playing.value = false;
    seek(tick.value + n * TPY);
    remember();
  };
  switch (e.key) {
    case ' ':
      if (el.tagName === 'BUTTON' && el.matches(':focus-visible')) return;
      if (opening.value) skipOpening();
      else playing.value = !playing.value;
      if (!playing.value) remember();
      break;
    case 'ArrowLeft':
      step(e.shiftKey ? -1 : -10);
      break;
    case 'ArrowRight':
      step(e.shiftKey ? 1 : 10);
      break;
    case '1': case '2': case '3': case '4':
      speed.value = +e.key - 1;
      break;
    case 'm': case 'M':
      showView(view.value === 'map' ? 'core' : 'map');
      break;
    case 'u': case 'U':
      if (layer.value === 'universe') showView(view.value);
      else toUniverse();
      break;
    case 'Enter':
      // On a button, Enter already means something.
      if (el.tagName !== 'BODY' || current.value?.k !== 'sys') return;
      visit(current.value.id);
      break;
    case 'f': case 'F':
      follow.value = !follow.value;
      break;
    default:
      return;
  }
  e.preventDefault();
};
