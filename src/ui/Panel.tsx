import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { makeBands, trace } from '../chart/bands';
import type { Timeline } from '../sim/timeline';
import { TPY, yearOf, type EraType, type Ev } from '../sim/types';
import { inkOf, INKDARK } from '../view/palette';
import { CivLink, Icon, inkFill, plain, Rich } from './bits';
import { CivCard, EventCard, StarCard } from './Cards';
import { Emblem, FaithCard } from './Lore';
import { Universe } from './Universe';
import {
  active, back, choose, chosen, current, drop, go, grown, L, layer, least, lines, link, modal, nameOfLine, openFile, playing, remember, save, say, seek, setLang, slow, sourceOf, state, tab, tick, type Tab,
} from './store';

export function Panel(): JSX.Element {
  const l = L.value.ui;
  const c = current.value;
  const body = useRef<HTMLDivElement>(null);
  const outside = layer.value === 'universe';
  const key = c ? `${c.k}${c.id}` : outside ? 'universe' : tab.value;
  useLayoutEffect(() => {
    if (c && body.current) body.current.scrollTop = 0;
  }, [key]);
  const share = async () => {
    remember();
    try {
      await navigator.clipboard.writeText(link());
      say(l.shared);
    } catch {
      say(l.shareFail);
    }
  };
  const tabs: [Tab, string][] = [['chronicle', l.chronicle], ['powers', l.powers], ['timelines', l.timelines]];
  return (
    <aside class="panel">
      <nav class="top">
        <button type="button" onClick={() => (modal.value = 'new')}>{l.newGalaxy}</button>
        <button type="button" onClick={share}>{l.share}</button>
        <button type="button" onClick={() => (modal.value = 'help')}>{l.help}</button>
        <button type="button" class="lang" lang={L.value.code === 'tr' ? 'en' : 'tr'} title={l.languageHint} onClick={() => setLang(L.value.code === 'tr' ? 'en' : 'tr')}>{l.language}</button>
      </nav>
      {c ? (
        <div class="crumb">
          <button type="button" class="back" onClick={back}>
            <Icon name="back" />
            {chosen.value.length > 1 ? l.back : tabs.find((t) => t[0] === tab.value)![1]}
          </button>
        </div>
      ) : outside ? (
        <div class="tabs"><h2>{L.value.lore.ui.universe}</h2></div>
      ) : (
        <div class="tabs" role="tablist">
          {tabs.map(([id, text]) => (
            <button key={id} type="button" role="tab" aria-selected={tab.value === id} onClick={() => (tab.value = id)}>
              {text}
              {id === 'timelines' && lines.value.length > 1 && <small>{lines.value.length}</small>}
            </button>
          ))}
        </div>
      )}
      <div class={`scroll ${c ? 'card' : outside ? 'universe' : tab.value}`} ref={body} key={key}>
        {c?.k === 'civ' ? <CivCard id={c.id} /> : c?.k === 'sys' ? <StarCard id={c.id} /> : c?.k === 'ev' ? <EventCard id={c.id} /> : c?.k === 'faith' ? <FaithCard id={c.id} /> : outside ? <Universe /> : tab.value === 'chronicle' ? <Chronicle /> : tab.value === 'powers' ? <Powers /> : <Timelines />}
      </div>
    </aside>
  );
}

// ------------------------------------------------------------------ chronicle

export function Row({ e, year = true }: { e: Ev; year?: boolean }): JSX.Element {
  const told = L.value.event(e, sourceOf(active.value));
  return (
    <button type="button" class={`row imp${e.imp} k-${e.kind}`} onClick={() => choose({ k: 'ev', id: e.id })}>
      {year && <span class="when">{yearOf(e.t)}</span>}
      <span class="what">
        <strong><Rich text={told.title} /></strong>
        {e.imp >= 4 && told.body.length > 0 && <span class="more"><Rich text={told.body} /></span>}
      </span>
    </button>
  );
}

const PAGE = 70;

function Chronicle(): JSX.Element {
  const l = L.value;
  const pages = useSignal(1);
  const t = active.value;
  const now = slow.value;
  void grown.value;
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const rows: Ev[] = [];
  let more = false;
  for (let i = t.after(now) - 1; i >= 0; i--) {
    const e = t.log[i]!;
    if (e.kind !== 'era' && e.imp < least.value) continue;
    if (rows.length >= pages.value * PAGE) {
      more = true;
      break;
    }
    rows.push(e);
  }
  rows.reverse();
  // Name the era the page opens in, even when it began further back.
  if (rows.length && rows[0]!.kind !== 'era')
    for (let i = rows[0]!.id - 1; i >= 0; i--)
      if (t.log[i]!.kind === 'era') {
        rows.unshift(t.log[i]!);
        break;
      }

  // Stay with the newest line, unless the reader has scrolled up.
  const last = rows[rows.length - 1]?.id;
  useLayoutEffect(() => {
    const s = list.current!.parentElement!;
    if (stick.current) s.scrollTop = s.scrollHeight;
  }, [last, least.value, l.code, t.id]);
  useEffect(() => {
    const s = list.current!.parentElement!;
    const on = () => (stick.current = s.scrollHeight - s.scrollTop - s.clientHeight < 60);
    s.addEventListener('scroll', on, { passive: true });
    return () => s.removeEventListener('scroll', on);
  }, []);

  return (
    <div class="chron" ref={list}>
      <div class="filter pills" role="group">
        <button type="button" aria-pressed={least.value === 3} onClick={() => (least.value = 3)}>{l.ui.major}</button>
        <button type="button" aria-pressed={least.value === 1} onClick={() => (least.value = 1)}>{l.ui.all}</button>
      </div>
      {more && (
        <button type="button" class="earlier" onClick={() => { stick.current = false; pages.value++; }}>
          {l.ui.earlier}
        </button>
      )}
      {rows.map((e) =>
        e.kind === 'era' ? (
          <h2 key={e.id}>
            {l.era(e.p.type as EraType, e.civs.map((i) => t.now.civs[i]!), Number(e.p.n))}
            <small>{yearOf(e.t)}</small>
          </h2>
        ) : (
          <Row key={e.id} e={e} />
        ),
      )}
    </div>
  );
}

// ------------------------------------------------------------------ powers

function Powers(): JSX.Element {
  const l = L.value;
  const { s, at } = state.value;
  const t = active.value;
  const live = s.live.map((i) => s.civs[i]!).sort((a, b) => b.share - a.share || a.id - b.id);
  const top = Math.max(0.01, live[0]?.share ?? 1);
  const old = t.power[Math.max(0, Math.floor(at / TPY) - 25)];
  const war = new Set(s.wars.flatMap((w) => [...w.sa, ...w.sb]));
  return (
    <div class="powers">
      {s.blight && (
        <button type="button" class="power blight" onClick={() => choose({ k: 'civ', id: s.blight!.id })}>
          <Emblem civ={s.civs[s.blight.id]!} size={34} />
          <b>{l.root(s.civs[s.blight.id]!)}</b>
          <span class="num">{l.systems(s.blight.size)}</span>
        </button>
      )}
      {live.map((c) => {
        const was = old ? old.share[old.ids.indexOf(c.id)] : undefined;
        const d = was === undefined ? 0 : c.share - was;
        return (
          <button type="button" class="power" key={c.id} onClick={() => choose({ k: 'civ', id: c.id })}>
            <Emblem civ={c} size={34} />
            <b>{l.full(c)}</b>
            <span class="num">
              {`${(c.share * 100).toFixed(0)}%`}
              <i class={d > 0.012 ? 'up' : d < -0.012 ? 'down' : 'flat'} aria-hidden="true" />
            </span>
            <span class="track"><i style={{ width: `${(c.share / top) * 100}%`, background: inkFill(c) }} /></span>
            <small>
              {l.systems(c.size)}
              {war.has(c.id) && <em>{l.ui.atWarNow}</em>}
            </small>
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ timelines

function Mini({ t }: { t: Timeline }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  const head = Math.floor(t.head / 40);
  useEffect(() => {
    const el = ref.current!;
    const W = 340;
    const H = 54;
    el.width = W * 2;
    el.height = H * 2;
    const c = el.getContext('2d')!;
    c.scale(2, 2);
    const b = makeBands(t, t.head, 130);
    for (const id of b.order) {
      trace(c, b, id, (i, v) => [(b.t[i]! / Math.max(1, t.head)) * W, v * H]);
      c.fillStyle = inkOf(t.now.civs[id]);
      c.fill();
      c.strokeStyle = INKDARK;
      c.lineWidth = 0.4;
      c.stroke();
    }
  }, [t, head]);
  return <canvas ref={ref} aria-hidden="true" />;
}

function Timelines(): JSX.Element {
  const l = L.value;
  const u = l.ui;
  const file = useRef<HTMLInputElement>(null);
  void grown.value;
  void slow.value;
  const copy = async () => {
    const t = active.value;
    const src = sourceOf(t);
    const out = [`${u.title}: ${t.world.settings.seed}`];
    for (const e of t.log) {
      if (e.t > tick.value) break;
      if (e.kind === 'era') out.push('', `## ${plain(l.event(e, src).title)} (${yearOf(e.t)})`, '');
      else if (e.imp >= 3) {
        const x = l.event(e, src);
        out.push(`${yearOf(e.t)}  ${[plain(x.title), plain(x.body)].filter(Boolean).join('. ').replace(/\.\./g, '.')}`);
      }
    }
    try {
      await navigator.clipboard.writeText(out.join('\n'));
      say(u.copiedText);
    } catch {
      say(u.shareFail);
    }
  };
  return (
    <div class="lines">
      {lines.value.map((t) => {
        const here = t === active.value;
        return (
          <section key={t.id} class={here ? 'line here' : 'line'}>
            <header>
              <h2>{nameOfLine(t)}</h2>
              {here ? <span class="mark">{u.current}</span> : <button type="button" onClick={() => { go(t); remember(); }}>{u.switchTo}</button>}
              {t.forkOf && <button type="button" class="quiet" onClick={() => drop(t)}>{u.remove}</button>}
            </header>
            <button type="button" class="mini" disabled={here} aria-label={`${u.switchTo}: ${nameOfLine(t)}`} onClick={() => { go(t); remember(); }}>
              <Mini t={t} />
              {t.forkOf && <i style={{ left: `${(t.forkAt / Math.max(1, t.head)) * 100}%` }} />}
            </button>
            {t.forkOf && <p class="from">{plain(l.event(t.log[t.forkEvent]!, sourceOf(t)).title)}</p>}
            {here && t.forkOf && <Compare t={t} />}
          </section>
        );
      })}
      {lines.value.length === 1 && <p class="hint">{u.noForks}</p>}
      <footer>
        <button type="button" onClick={copy}>{u.copyText}</button>
        <button type="button" onClick={save}>{u.save}</button>
        <button type="button" onClick={() => file.current!.click()}>{u.open}</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) { playing.value = false; void openFile(f); } e.currentTarget.value = ''; }} />
      </footer>
    </div>
  );
}

/** What has become different since the split, at the moment being looked at. */
function Compare({ t }: { t: Timeline }): JSX.Element {
  const l = L.value;
  const u = l.ui;
  const at = slow.value;
  const base = t.forkOf!;
  if (base.head < at) base.advance(at);
  const here = t.stateAt(at);
  const there = base.stateAt(at);
  const best = (s: typeof here) => s.live.map((i) => s.civs[i]!).sort((a, b) => b.share - a.share)[0];
  const keys = (s: typeof here) => new Map(s.live.map((i) => [s.civs[i]!.root, s.civs[i]!]));
  const A = keys(here);
  const B = keys(there);
  const onlyA = [...A].filter(([k]) => !B.has(k)).map(([, c]) => c);
  const onlyB = [...B].filter(([k]) => !A.has(k)).map(([, c]) => c);
  const n = at > t.forkAt ? t.aftermath(t.forkEvent, at).length : 0;
  const d = t.differs(at);
  const a = best(here);
  const b = best(there);
  const names = (xs: typeof onlyA) => (xs.length ? xs.map((c) => l.root(c)).join(', ') : u.none);
  return (
    <div class="compare">
      <p>{d ? u.differ(d) : u.tracedNone}</p>
      {n > 0 && <p>{u.traced(n)}</p>}
      <h3>{u.compareTitle(yearOf(at))}</h3>
      <table>
        <thead><tr><td /><th scope="col">{nameOfLine(t)}</th><th scope="col">{nameOfLine(base)}</th></tr></thead>
        <tbody>
          <tr><th scope="row">{u.strongest}</th><td>{a && <CivLink id={a.id} />}</td><td>{b && l.root(b)}</td></tr>
          <tr><th scope="row">{u.powers}</th><td>{here.live.length}</td><td>{there.live.length}</td></tr>
        </tbody>
      </table>
      <dl>
        <dt>{u.onlyHere}</dt><dd>{names(onlyA)}</dd>
        <dt>{u.onlyThere}</dt><dd>{names(onlyB)}</dd>
      </dl>
    </div>
  );
}

export const jump = (t: number): void => {
  playing.value = false;
  seek(t);
  remember();
};
