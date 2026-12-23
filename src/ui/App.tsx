import { effect } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { yearOf } from '../sim/types';
import { plain } from './bits';
import { StripBar, Toolbar } from './Controls';
import { Modals } from './Modals';
import { Panel } from './Panel';
import { drawStrip, lettersReady, makeRoom, onKey, openStage, Stage, theView } from './Stage';
import { active, chosen, focus, L, lang, noGl, opening, playing, sourceOf, still, toast, tracing, view } from './store';

/** Play the opening: six centuries in a few seconds. */
export const beginOpening = (): void => {
  const t = active.value;
  if (still || noGl.value) {
    t.advance(2400);
    openStage(t.head);
    return;
  }
  playing.value = false;
  openStage(0);
  opening.value = true;
};

export function App(): JSX.Element {
  const said = toast.value;
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    // Another link pasted into the same tab only changes the hash.
    const other = () => location.reload();
    window.addEventListener('hashchange', other);
    void document.fonts.ready.then(lettersReady);
    const stops = [
      effect(() => {
        document.documentElement.lang = lang.value;
        document.title = `${L.value.ui.title}: ${L.value.ui.tagline}`;
      }),
      // Follow the thread of causes through the galaxy, and come back afterwards.
      effect(() => {
        const id = tracing.value;
        const t = active.value;
        const l = L.value;
        const v = theView();
        if (!v) return;
        if (id < 0 || !t.log[id]) {
          if (was) {
            v.setThread([], []);
            view.value = was;
            makeRoom();
            v.preset(was);
            was = null;
          }
          return;
        }
        const ids = t.thread(id);
        v.setThread(ids, ids.map((i) => ({ year: String(yearOf(t.log[i]!.t)), title: plain(l.event(t.log[i]!, sourceOf(t)).title) })));
        if (!was) was = view.peek();
        view.value = 'core';
        makeRoom();
        requestAnimationFrame(() => theView()?.frameThread());
      }),
      effect(() => {
        void focus.value;
        void active.value;
        void chosen.value;
        void L.value;
        drawStrip(true);
        theView()?.stir();
      }),
    ];
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('hashchange', other);
      stops.forEach((f) => f());
    };
  }, []);
  return (
    <div class={opening.value ? 'app opening' : 'app'}>
      <Stage />
      <Toolbar />
      <StripBar />
      <Panel />
      <Modals />
      {said && <p class="toast" role="status" key={said.n}>{said.text}</p>}
    </div>
  );
}
let was: 'map' | 'core' | null = null;
