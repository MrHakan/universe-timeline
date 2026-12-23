import type { ComponentChildren, JSX } from 'preact';
import { ACTS, TPY, yearOf, type ActType, type Ev } from '../sim/types';
import { inkOf, WAR } from '../view/palette';
import { Bar, CivLink, Fact, inkFill, inkText, Rich, Swatch } from './bits';
import { Emblem, People, Reigns, War, Worlds } from './Lore';
import { jump, Row } from './Panel';
import { active, choose, inside, intervene, L, noGl, playing, slow, sourceOf, state, tracing } from './store';
import { leaveSystem, theView, visit } from './Stage';

// ------------------------------------------------------------------ one event

export function EventCard({ id }: { id: number }): JSX.Element | null {
  const l = L.value;
  const u = l.ui;
  const t = active.value;
  const e = t.log[id];
  if (!e) return null;
  const told = l.event(e, sourceOf(t));
  const at = slow.value;
  const led = t.led[id]!.map((i) => t.log[i]!).filter((x) => x.t <= Math.max(at, e.t) && x.kind !== 'ruler');
  const main = [...led].sort((a, b) => b.imp - a.imp || a.t - b.t).slice(0, 9).sort((a, b) => a.t - b.t);
  const chain = t.thread(id);
  const on = tracing.value === id;
  const after = e.kind === 'act' ? t.aftermath(id, at).length : 0;
  return (
    <article class="event-card">
      <button type="button" class="date" title={u.goTo} onClick={() => jump(e.t)}>{yearOf(e.t)}</button>
      <h2><Rich text={told.title} live /></h2>
      {told.body.length > 0 && <p class="lead"><Rich text={told.body} live /></p>}
      {e.kind === 'act' && <p class="traced">{after ? u.traced(after) : u.tracedNone}</p>}
      {chain.length > 1 ? (
        <section class={on ? 'thread on' : 'thread'}>
          <header>
            <h3>{u.thread}</h3>
            <button type="button" class="key" onClick={() => { playing.value = false; tracing.value = on ? -1 : id; }}>{on ? u.closeThread : u.showThread}</button>
          </header>
          <ol>
            {chain.map((i) => (
              <li key={i} class={i === id ? 'self' : ''}>
                {i === id ? <Row e={t.log[i]!} /> : <Row e={t.log[i]!} />}
              </li>
            ))}
          </ol>
        </section>
      ) : (
        e.kind !== 'act' && <p class="hint">{u.noCause}</p>
      )}
      <War e={e} />
      <section>
        <h3>{u.ledTo}</h3>
        {main.length ? main.map((x) => <Row key={x.id} e={x} />) : <p class="hint">{u.nothingYet}</p>}
      </section>
    </article>
  );
}

// ------------------------------------------------------------------ one civilization

export function CivCard({ id }: { id: number }): JSX.Element | null {
  const l = L.value;
  const u = l.ui;
  const t = active.value;
  const { s, at } = state.value;
  const last = t.now.civs[id];
  if (!last) return null;
  // Before it was founded there is nothing to show but its name.
  const c = s.civs[id] ?? last;
  const here = !!s.civs[id] && (s.civs[id]!.died < 0 || s.civs[id]!.died > at);
  const blight = c.origin === 'blight';
  const mine: Ev[] = [];
  for (let i = t.after(at) - 1; i >= 0 && mine.length < 14; i--) {
    const e = t.log[i]!;
    if (e.imp >= 2 && e.civs.includes(id)) mine.push(e);
  }
  const foes = new Set<number>();
  for (const w of s.wars) {
    if (w.sa.includes(id)) w.sb.forEach((x) => foes.add(x));
    if (w.sb.includes(id)) w.sa.forEach((x) => foes.add(x));
  }
  const rels = [...s.rels.values()].filter((r) => (r.a === id || r.b === id) && r.met >= 0).map((r) => ({ id: r.a === id ? r.b : r.a, att: r.att })).filter((r) => s.live.includes(r.id)).sort((a, b) => b.att - a.att);
  const shown = rels.length > 6 ? [...rels.slice(0, 3), ...rels.slice(-3)] : rels;
  return (
    <article class="civ-card" style={{ '--ink': inkFill(c) }}>
      <header class="flag with-emblem">
        <Emblem civ={here ? c : last} size={74} />
        <h2>{l.full(here ? c : last)}</h2>
        <p>
          {last.died >= 0 && last.died <= at ? `${yearOf(last.born)} – ${yearOf(last.died)}` : `${u.founded}: ${yearOf(last.born)}`}
          {!here && <em>{u.gone}</em>}
        </p>
      </header>
      <Spark id={id} />
      {here && !blight && (
        <>
          <dl class="facts">
            <Fact name={u.shareOfPower}><b>{(c.share * 100).toFixed(1).replace('.', l.code === 'tr' ? ',' : '.')}%</b></Fact>
            <Fact name={u.size}><b>{c.size}</b></Fact>
            <Fact name={u.people}>{l.people(c.pop)}</Fact>
            <Fact name={u.fleet}>{Math.round(c.fleet)}</Fact>
            <Fact name={u.tech}>{c.tech.toLocaleString(l.locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}</Fact>
            <Fact name={u.capital}><button type="button" class="as-text" onClick={() => choose({ k: 'sys', id: c.capital })}>{s.name[c.capital]}</button></Fact>
            <Fact name={u.ruler}>{c.ruler.name}, {l.trait(c.ruler.trait)}</Fact>
            <Fact name={u.faith}>{c.faith >= 0 ? <FaithLink id={c.faith} /> : u.none}</Fact>
          </dl>
          <div class="meters">
            <label><span>{u.stability}</span><Bar value={c.stab / 100} label={u.stability} color={c.stab < 30 ? WAR : undefined} /></label>
            <label title={u.vigorHint}><span>{u.vigor}</span><Bar value={c.vigor} label={u.vigor} color={c.vigor < 0.25 ? WAR : undefined} /></label>
          </div>
          <dl class="ties">
            <dt>{u.war}</dt>
            <dd>{foes.size ? [...foes].map((x) => <CivLink key={x} id={x} />) : u.noWars}</dd>
            <dt>{u.allies}</dt>
            <dd>{c.allies.length ? c.allies.map((x) => <CivLink key={x} id={x} />) : u.noAllies}</dd>
          </dl>
          <People id={id} />
          <Interventions civ={id} sys={-1} types={['golden', 'tech', 'peace', 'feud', 'revolt', 'death']} />
          {shown.length > 0 && (
            <section>
              <h3>{u.relations}</h3>
              <div class="rels">
                {shown.map((r) => (
                  <div key={r.id} class="rel">
                    <CivLink id={r.id} />
                    <span class="scale" role="img" aria-label={String(Math.round(r.att))}>
                      <i style={r.att < 0 ? { right: '50%', width: `${-r.att / 2}%`, background: WAR } : { left: '50%', width: `${r.att / 2}%`, background: '#8fe0b8' }} />
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
      <section>
        <h3>{u.chronicle}</h3>
        {mine.map((e) => <Row key={e.id} e={e} />)}
      </section>
      {!blight && <Reigns id={id} />}
    </article>
  );
}

function FaithLink({ id }: { id: number }): JSX.Element {
  return <button type="button" class="as-text" onClick={() => choose({ k: 'faith', id })}>{L.value.faith(active.value.now.faiths[id]!.name)}</button>;
}

/** Its share of all power, from its founding to now. */
function Spark({ id }: { id: number }): JSX.Element | null {
  const t = active.value;
  const at = slow.value;
  const c = t.now.civs[id]!;
  const from = Math.floor(c.born / TPY);
  const to = Math.min(t.power.length - 1, Math.floor((c.died >= 0 ? Math.min(c.died, at) : at) / TPY));
  if (to - from < 3) return null;
  const step = Math.max(1, Math.floor((to - from) / 170));
  const v: number[] = [];
  for (let i = from; i <= to; i += step) {
    const p = t.power[i]!;
    const k = p.ids.indexOf(id);
    v.push(k < 0 ? 0 : p.share[k]!);
  }
  const top = Math.max(0.12, ...v);
  const d = v.map((y, i) => `${((i / (v.length - 1)) * 100).toFixed(2)} ${(30 - (y / top) * 29).toFixed(2)}`).join('L');
  return (
    <svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <path d={`M0 30L${d}L100 30Z`} fill={inkFill(c)} />
    </svg>
  );
}

// ------------------------------------------------------------------ one star

export function StarCard({ id }: { id: number }): JSX.Element {
  const l = L.value;
  const u = l.ui;
  const t = active.value;
  const { s, at } = state.value;
  const g = t.world.galaxy.stars[id]!;
  const own = s.owner[id]!;
  const c = own >= 0 ? s.civs[own]! : undefined;
  const settled = c && c.origin !== 'blight';
  const core = s.core[id]!;
  const runs: { who: number; from: number; to: number }[] = [];
  const r = t.owners;
  for (let i = 0; i < r.star.length; i++) if (r.star[i] === id && r.from[i]! <= at) runs.push({ who: r.who[i]!, from: r.from[i]!, to: r.to[i]! < 0 ? at : Math.min(at, r.to[i]!) });
  const works = s.works.filter((w) => w.sys === id && w.done >= 0);
  return (
    <article class="star-card">
      <header class="flag" style={{ '--ink': c ? inkFill(c) : '#33479f' }}>
        <h2>{s.name[id] || g.code}</h2>
        <p>{u.star[g.cls]}{s.name[id] ? `, ${g.code}` : ''}</p>
      </header>
      {!noGl.value && (inside.value === id ? <button type="button" class="go enter" onClick={leaveSystem}>{l.lore.ui.leaveSystem}</button> : <button type="button" class="go enter" onClick={() => visit(id)}>{l.lore.ui.enterSystem}</button>)}
      <dl class="facts">
        <Fact name={u.owner}>{c ? <CivLink id={own} /> : u.unclaimed}</Fact>
        {settled && core >= 0 && core !== own && <Fact name={u.feelsLike}><CivLink id={core} /></Fact>}
        {s.occ[id]! >= 0 && <Fact name={u.heldBy}><CivLink id={s.occ[id]!} /></Fact>}
        {settled && <Fact name={u.people}>{l.people(s.pop[id]!)}</Fact>}
        {settled && s.faith[id]! >= 0 && <Fact name={u.faith}><FaithLink id={s.faith[id]!} /></Fact>}
      </dl>
      <div class="meters">
        <label><span>{u.habitability}</span><Bar value={g.hab} label={u.habitability} /></label>
        <label><span>{u.riches}</span><Bar value={g.rich} label={u.riches} /></label>
        {settled && <label><span>{u.development}</span><Bar value={s.dev[id]! / 130} label={u.development} /></label>}
        {settled && <label><span>{u.unrestLabel}</span><Bar value={s.unrest[id]! / 100} label={u.unrestLabel} color={s.unrest[id]! > 55 ? WAR : undefined} /></label>}
      </div>
      {(g.site || works.length > 0 || s.sick[id]! > 0 || s.ruin[id]! > 0.25) && (
        <ul class="notes">
          {works.map((w) => <li key={w.type}><b>{l.work(w.type)}</b> {l.workDoes(w.type)}</li>)}
          {g.site && <li>{s.dug[id] ? u.siteOpen : u.site}</li>}
          {s.sick[id]! > 0 && <li>{u.sick}</li>}
          {s.ruin[id]! > 0.25 && <li>{u.ruined}</li>}
        </ul>
      )}
      <Worlds id={id} />
      <Interventions civ={-1} sys={id} types={['nova', 'seed', 'awaken', 'blight']} />
      {runs.length > 0 && (
        <section>
          <h3>{u.history}</h3>
          <div class="ruled" aria-hidden="true">
            {runs.map((x, i) => <i key={i} style={{ left: `${(x.from / Math.max(1, at)) * 100}%`, width: `${((x.to - x.from) / Math.max(1, at)) * 100}%`, background: inkOf(t.now.civs[x.who]) }} />)}
          </div>
          <ol class="rulers">
            {runs.slice(-14).reverse().map((x, i) => (
              <li key={i}>
                <button type="button" class="when as-text" title={u.goTo} onClick={() => jump(x.from)}>{yearOf(x.from)}</button>
                <Swatch civ={t.now.civs[x.who]} />
                <button type="button" class="as-text" style={{ color: inkText(t.now.civs[x.who]) }} onClick={() => choose({ k: 'civ', id: x.who })}><b>{l.root(t.now.civs[x.who]!)}</b></button>
                <em>{l.years(Math.max(1, Math.round((x.to - x.from) / TPY)))}</em>
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}

// ------------------------------------------------------------------ the observer's hand

function Interventions({ civ, sys, types }: { civ: number; sys: number; types: ActType[] }): JSX.Element {
  const u = L.value.ui;
  const t = active.value;
  const at = slow.value;
  const past = at < t.head;
  const can = types.filter((x) => t.can(at, x, civ, sys));
  // Some things can never apply to this star; the rest are shown with the reason they cannot happen now.
  const cannot = types.filter((x) => !can.includes(x) && u.cannot[x]);
  if (!can.length && !cannot.length) return <></>;
  const item = (x: ActType, ok: boolean): ComponentChildren => (
    <button key={x} type="button" disabled={!ok} onClick={() => { playing.value = false; intervene(x, civ, sys); theView()?.stir(); }}>
      <b>{u.acts[x][0]}</b>
      <span>{ok ? u.acts[x][1] : u.cannot[x]}</span>
    </button>
  );
  return (
    <section class="acts">
      <h3>{u.intervene}</h3>
      <p class="hint">{past ? u.interveneFork(yearOf(at)) : u.interveneNow}</p>
      <div>
        {ACTS.filter((x) => types.includes(x)).map((x) => (can.includes(x) ? item(x, true) : cannot.includes(x) ? item(x, false) : null))}
      </div>
    </section>
  );
}
