import { signal, useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { Strip } from '../chart/strip';
import { yearOf } from '../sim/types';
import { Icon, Pills, Swatch } from './bits';
import { drawStrip, setStrip, showView, skipOpening, theStrip, toUniverse } from './Stage';
import { active, follow, L, layer, modal, opening, overlay, playing, remember, seek, speed, SPEEDS, tick, view } from './store';

export function Toolbar(): JSX.Element {
  const l = L.value.ui;
  const toggle = () => {
    if (opening.value) return skipOpening();
    playing.value = !playing.value;
    if (!playing.value) remember();
  };
  return (
    <div class="toolbar">
      <button type="button" class="play" onClick={toggle} aria-label={playing.value ? l.pause : l.play} title={playing.value ? l.pause : l.play}>
        <Icon name={playing.value ? 'pause' : 'play'} />
      </button>
      <Pills label={l.speed} value={speed.value} onPick={(v) => (speed.value = v)} options={SPEEDS.map((s, i) => ({ id: i, text: `${s}×`, hint: l.perSecond(s) }))} />
      <Latest />
      <Pills label={`${l.map} / ${l.core}`} value={layer.value === 'galaxy' ? view.value : layer.value} onPick={(v) => (v === 'universe' ? toUniverse() : showView(v as 'map' | 'core'))} options={[{ id: 'universe', text: L.value.lore.ui.universe, hint: L.value.lore.ui.universeHint }, { id: 'map', text: l.map, hint: l.mapHint }, { id: 'core', text: l.core, hint: l.coreHint }]} />
      {layer.value === 'galaxy' && <Pills label={l.rule} value={overlay.value} onPick={(v) => (overlay.value = v)} options={[{ id: 'rule', text: l.rule }, { id: 'faith', text: l.faithView }, { id: 'wealth', text: l.wealth }, { id: 'unrest', text: l.unrest }]} />}
      <div class="pills">
        <button type="button" aria-pressed={follow.value} title={l.followHint} onClick={() => (follow.value = !follow.value)}>
          {l.follow}
        </button>
      </div>
      <button type="button" class="wide" onClick={() => { playing.value = false; modal.value = 'poster'; }}>
        {l.chart}
      </button>
    </div>
  );
}

/** Only there when you have gone back in time. */
function Latest(): JSX.Element {
  const l = L.value.ui;
  const behind = tick.value < active.value.head - 1;
  return (
    <button type="button" class="latest" disabled={!behind} title={l.toNow} aria-label={l.toNow} onClick={() => { seek(active.value.head); remember(); }}>
      <Icon name="end" />
    </button>
  );
}

export function StripBar(): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const over = useSignal<{ x: number; y: number; id: number; t: number } | null>(null);
  const drag = useRef(false);

  useEffect(() => {
    const s = new Strip(canvas.current!);
    setStrip(s);
    const fit = () => {
      s.resize(box.current!.clientWidth, box.current!.clientHeight);
      drawStrip(true);
      // Nudge the cursor, whose place depends on the width.
      tick.value = tick.peek();
      width.value = box.current!.clientWidth;
    };
    const ro = new ResizeObserver(fit);
    ro.observe(box.current!);
    return () => {
      ro.disconnect();
      setStrip(null);
    };
  }, []);

  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const move = (e: PointerEvent) => {
    const s = theStrip();
    if (!s) return;
    const p = at(e);
    if (drag.current) seek(s.tick(p.x));
    if (e.pointerType !== 'touch' || drag.current) over.value = { ...p, id: s.hit(p.x, p.y), t: Math.min(s.tick(p.x), active.value.head) };
  };
  const end = () => {
    if (!drag.current) return;
    drag.current = false;
    over.value = null;
    remember();
  };
  const l = L.value.ui;
  const o = over.value;
  const t = active.value;
  return (
    <div
      class="strip"
      ref={box}
      role="slider"
      tabIndex={0}
      aria-label={l.scrub}
      aria-valuemin={yearOf(0)}
      aria-valuemax={yearOf(t.head)}
      aria-valuenow={yearOf(tick.value)}
      title=""
      onPointerDown={(e) => {
        if (e.button) return;
        if (opening.value) return skipOpening();
        box.current!.setPointerCapture(e.pointerId);
        playing.value = false;
        drag.current = true;
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerLeave={() => (over.value = null)}
    >
      <canvas ref={canvas} aria-hidden="true" />
      <Cursor />
      {o && !drag.current && (
        <div class="strip-tip" style={{ transform: `translate(${Math.max(70, Math.min(width.value - 70, o.x))}px,${o.y}px)` }} aria-hidden="true">
          {o.id >= 0 && <Swatch civ={t.now.civs[o.id]} />}
          {o.id >= 0 && <b>{L.value.root(t.now.civs[o.id]!)}</b>}
          <span>{yearOf(o.t)}</span>
        </div>
      )}
    </div>
  );
}

const width = signal(0);

function Cursor(): JSX.Element {
  const head = Math.max(active.value.head, 240);
  const frac = Math.min(1, tick.value / head);
  // Keep the year readable at either end.
  const x = frac * width.value;
  const edge = -23 + Math.max(0, 23 - x) - Math.max(0, 23 - (width.value - x));
  return (
    <>
      <div class="ahead" style={{ left: `${frac * 100}%` }} />
      <div class="cursor" style={{ left: `min(100% - 1.5px, ${frac * 100}%)` }}>
        <span style={{ translate: `${edge}px 0` }}>{yearOf(tick.value)}</span>
      </div>
    </>
  );
}
