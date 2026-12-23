import { useSignal } from '@preact/signals';
import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { drawPoster, POSTER_W, posterMap } from '../chart/poster';
import type { Temper } from '../sim/galaxy';
import { CIV_CHOICES, STAR_CHOICES } from '../sim/timeline';
import { Icon, Pills } from './bits';
import { beginOpening } from './App';
import { active, download, L, modal, sourceOf, start } from './store';

function Sheet({ title, wide, children }: { title: string; wide?: boolean; children: ComponentChildren }): JSX.Element {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = box.current!;
    const from = document.activeElement as HTMLElement | null;
    d.showModal();
    return () => {
      d.close();
      from?.focus?.();
    };
  }, []);
  const close = () => (modal.value = null);
  return (
    <dialog ref={box} class={wide ? 'sheet wide' : 'sheet'} aria-label={title} onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => e.target === box.current && close()}>
      <div class="inner">
        <button type="button" class="x" aria-label={L.value.ui.close} onClick={close}><Icon name="close" /></button>
        {children}
      </div>
    </dialog>
  );
}

const A = ['Amber', 'Cobalt', 'Hollow', 'Silver', 'Ninth', 'Quiet', 'Burning', 'Northern', 'Salt', 'Glass', 'Lost', 'First'];
const B = ['Harbor', 'Orchard', 'Lantern', 'Meridian', 'Tide', 'Archive', 'Garden', 'Compass', 'Winter', 'Foundry', 'Choir', 'Ember'];
const randomSeed = (): string => `${A[Math.floor(Math.random() * A.length)]} ${B[Math.floor(Math.random() * B.length)]} ${10 + Math.floor(Math.random() * 90)}`;

function NewGalaxy(): JSX.Element {
  const u = L.value.ui;
  const was = active.value.world.settings;
  const seed = useSignal(randomSeed());
  const stars = useSignal(was.stars);
  const civs = useSignal(was.civs);
  const mood = useSignal<Temper>(was.temper);
  const begin = (e: Event) => {
    e.preventDefault();
    modal.value = null;
    start({ seed: seed.value.trim().slice(0, 40) || 'SOL-2200', stars: stars.value, civs: civs.value, temper: mood.value });
    beginOpening();
  };
  return (
    <Sheet title={u.newGalaxy}>
      <form class="new" onSubmit={begin}>
        <h2>{u.newGalaxy}</h2>
        <label class="seed">
          <span>{u.seed}</span>
          <input type="text" value={seed.value} maxLength={40} spellcheck={false} autocomplete="off" onInput={(e) => (seed.value = e.currentTarget.value)} />
          <small>{u.seedHint}</small>
        </label>
        <button type="button" class="dice" onClick={() => (seed.value = randomSeed())}><Icon name="dice" />{u.random}</button>
        <div class="field"><span>{u.stars}</span><Pills label={u.stars} value={stars.value} onPick={(v) => (stars.value = v)} options={STAR_CHOICES.map((n) => ({ id: n, text: String(n) }))} /></div>
        <div class="field"><span>{u.civs}</span><Pills label={u.civs} value={civs.value} onPick={(v) => (civs.value = v)} options={CIV_CHOICES.map((n) => ({ id: n, text: String(n) }))} /></div>
        <div class="field"><span>{u.mood}</span><Pills label={u.mood} value={mood.value} onPick={(v) => (mood.value = v)} options={(['calm', 'balanced', 'volatile', 'chaos'] as Temper[]).map((m) => ({ id: m, text: u.moods[m] }))} /></div>
        <button type="submit" class="go">{u.begin}</button>
      </form>
    </Sheet>
  );
}

function Help(): JSX.Element {
  const u = L.value.ui;
  return (
    <Sheet title={u.help}>
      <div class="help">
        <h2>{u.tagline}</h2>
        <dl>{u.helpItems.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
        <table><tbody>{u.keys.map(([a, b]) => <tr key={a}><th scope="row"><kbd>{a}</kbd></th><td>{b}</td></tr>)}</tbody></table>
      </div>
    </Sheet>
  );
}

function Poster(): JSX.Element {
  const l = L.value;
  const canvas = useRef<HTMLCanvasElement>(null);
  const t = active.value;
  const name = `${t.world.settings.seed.replace(/[^\w-]+/g, '_')}-${2200 + Math.floor(t.head / 4)}.png`;
  // Phones refuse very large canvases, so stay under sixteen million pixels.
  const scale = Math.min(1.5, Math.sqrt(15.5e6 / (POSTER_W * posterMap(t).height)));
  useEffect(() => {
    drawPoster(canvas.current!, t, l, sourceOf(t), scale);
  }, [t, l]);
  const keep = () => canvas.current!.toBlob((b) => b && download(b, name), 'image/png');
  return (
    <Sheet title={l.ui.chart} wide>
      <div class="poster">
        <div class="bar-top">
          <button type="button" class="go" onClick={keep}>{l.ui.posterSave}</button>
        </div>
        <canvas ref={canvas} role="img" aria-label={`${l.ui.posterTitle}. ${l.ui.posterHint}`} />
      </div>
    </Sheet>
  );
}

export function Modals(): JSX.Element | null {
  const m = modal.value;
  return m === 'new' ? <NewGalaxy /> : m === 'help' ? <Help /> : m === 'poster' ? <Poster /> : null;
}
