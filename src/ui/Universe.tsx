import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Timeline } from '../sim/timeline';
import { TPY } from '../sim/types';
import { galaxyName, memberOf } from '../sim/universe';
import { inkOf, mixHex, GROUND, STAR_TINT } from '../view/palette';
import { Swatch } from './bits';
import { visitGalaxy } from './Stage';
import { active, cosmos, L, slow } from './store';

/** Every galaxy of the universe at this moment. */
export function Universe(): JSX.Element {
  const l = L.value;
  const u = l.lore.ui;
  const c = cosmos.value;
  const at = slow.value;
  const here = memberOf(active.value.world.settings.seed);
  // The other histories are written in the background, so look again until all of them have caught up.
  const beat = useSignal(0);
  void beat.value;
  useEffect(() => {
    const id = setInterval(() => {
      if (c.lines.some((t) => !t || t.head < slow.peek())) beat.value++;
      else if (late.current) beat.value++;
      late.current = c.lines.some((t) => !t || t.head < slow.peek());
    }, 400);
    return () => clearInterval(id);
  }, [c]);
  const late = useRef(true);
  return (
    <div class="galaxies">
      <p class="hint">{u.otherGalaxies}</p>
      {c.settings.map((g, k) => {
        const t = c.lines[k];
        const known = !!t && t.head >= at;
        const p = known ? t.power[Math.floor(at / TPY)] : undefined;
        let top = -1;
        p?.ids.forEach((_, i) => (top < 0 || p.share[i]! > p.share[top]!) && (top = i));
        const lead = p && top >= 0 ? t!.now.civs[p.ids[top]!] : undefined;
        const name = galaxyName(g.seed);
        return (
          <button key={g.seed} type="button" class={k === here ? 'galaxy here' : 'galaxy'} aria-label={u.enterGalaxy(name)} onClick={() => visitGalaxy(k)}>
            <Little t={t ?? null} at={at} known={known} />
            <b>{name}</b>
            <span>{l.lore.shapes[t?.world.galaxy.shape ?? 'spiral']}{k === here && <em>{u.here}</em>}</span>
            <small>{!known ? u.stillForming : lead ? <><Swatch civ={lead} /> {l.ui.livePowers(p!.ids.length)}, {u.ledBy(l.root(lead))}</> : u.empty}</small>
          </button>
        );
      })}
    </div>
  );
}

/** A galaxy as a stamp: one dot for every star, in its owner's ink. */
function Little({ t, at, known }: { t: Timeline | null; at: number; known: boolean }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  const when = known ? Math.floor(at / 20) : -1;
  useEffect(() => {
    const el = ref.current!;
    const S = 132;
    el.width = el.height = S;
    if (!t) return;
    const c = el.getContext('2d')!;
    const st = t.world.galaxy.stars;
    const own = new Int16Array(st.length).fill(-1);
    const r = t.owners;
    if (known) for (let i = 0; i < r.star.length; i++) if (r.from[i]! <= at && (r.to[i]! < 0 || r.to[i]! > at)) own[r.star[i]!] = r.who[i]!;
    const k = S / 2 / 106;
    st.forEach((s, i) => {
      c.fillStyle = own[i]! >= 0 ? inkOf(t.now.civs[own[i]!]) : mixHex(STAR_TINT[s.cls]!, GROUND, 0.45);
      c.beginPath();
      c.arc(S / 2 + s.x * k, S / 2 + s.z * k, (own[i]! >= 0 ? t.world.galaxy.spacing * 0.56 : 2.4) * k, 0, 7);
      c.fill();
    });
  }, [t, when]);
  return <canvas ref={ref} aria-hidden="true" />;
}
