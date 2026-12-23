import { useSignal } from '@preact/signals';
import type { JSX } from 'preact';
import { reignsOf, warOf, type WarStory } from '../lore/deeds';
import { emblemOf } from '../lore/emblem';
import { bodyOf, customOf, leaningOf, peopleOf, practiceOf, styleOf, tenetOf } from '../lore/people';
import { levelOf, planetsOf, spread, worldNames, type Planet } from '../lore/planets';
import { TPY, yearOf, type Civ, type Ev } from '../sim/types';
import { INKDARK, inkOf, mixHex, PAPER, STAR_TINT } from '../view/palette';
import { CivLink, Fact, inkFill } from './bits';
import { Row, jump } from './Panel';
import { visit } from './Stage';
import { active, choose, inside, L, noGl, planet, slow, state } from './store';

export function Emblem({ civ, size }: { civ: Civ; size: number }): JSX.Element {
  const e = emblemOf(civ);
  return (
    <svg class="emblem" viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <rect width="100" height="100" fill={e.field} />
      {e.parts.map((p, i) => <path key={i} d={p.d} fill={p.fill} fill-rule="evenodd" />)}
    </svg>
  );
}

// ------------------------------------------------------------------ a people

export function People({ id }: { id: number }): JSX.Element {
  const l = L.value;
  const civs = active.value.now.civs;
  const c = state.value.s.civs[id] ?? civs[id]!;
  const p = peopleOf(civs, id);
  return (
    <section>
      <h3>{l.lore.ui.people}</h3>
      <p class="prose">
        {l.lore.people(p.root, l.lore.bodies[bodyOf(p)]!)} {l.lore.customs[customOf(p)]} {l.lore.styles[styleOf(civs, id)]} {l.lore.leanings[leaningOf(c.ethos)]}
      </p>
      {p.root !== c.root && <p class="kin">{l.lore.ui.descended}: <CivLink id={p.id} /></p>}
    </section>
  );
}

// ------------------------------------------------------------------ rulers

export function Reigns({ id }: { id: number }): JSX.Element | null {
  const l = L.value;
  const all = useSignal(false);
  const at = slow.value;
  const rs = reignsOf(active.value, id, at).reverse();
  if (!rs.length) return null;
  return (
    <section>
      <h3>{l.ui.rulers}</h3>
      <ol class="reigns">
        {(all.value ? rs : rs.slice(0, 7)).map((r) => {
          const did = [r.wars && l.lore.wars(r.wars), r.won && l.lore.won(r.won), r.lost && l.lore.lost(r.lost), r.works && l.lore.works(r.works), r.golden && l.lore.golden].filter(Boolean).join(', ');
          return (
            <li key={r.e.id}>
              <button type="button" class="when as-text" title={l.ui.goTo} onClick={() => jump(r.from)}>{yearOf(r.from)}</button>
              <div>
                <b>{l.lore.epithet(r.name, r.epithet)}</b>
                <em>{r.to < 0 ? l.lore.ui.now : l.years(Math.max(1, Math.round((r.to - r.from) / TPY)))}</em>
                <span>{[l.trait(r.trait), did].filter(Boolean).join(l.code === 'tr' ? '; ' : '; ')}</span>
              </div>
            </li>
          );
        })}
      </ol>
      {!all.value && rs.length > 7 && <button type="button" class="earlier" onClick={() => (all.value = true)}>{l.ui.earlier}</button>}
    </section>
  );
}

// ------------------------------------------------------------------ worlds

const LOOK: Record<Planet['type'], [string, string]> = {
  lava: ['#e8603c', '#8c2f2b'], rock: ['#a7a3b4', '#6f6b80'], desert: ['#e6bd6b', '#b98a45'], ocean: ['#5fa8dc', '#2f6fae'], garden: ['#7fc46e', '#3f8f86'], ice: ['#d8ecf7', '#9cc4de'],
  giant: ['#e0a07a', '#b8705c'], ringed: ['#e9cf97', '#c09a62'], belt: ['#b9aa9a', '#857a70'],
};

export function Worlds({ id }: { id: number }): JSX.Element {
  const l = L.value;
  const t = active.value;
  const { s } = state.value;
  const g = t.world.galaxy.stars[id]!;
  const ps = planetsOf(t.world.seed, id, g);
  // Inside the system, the card and the picture show the same world.
  const there = inside.value === id;
  const mine = useSignal(-1);
  const pick = there ? planet : mine;
  const own = s.owner[id]!;
  const c = own >= 0 && s.civs[own]!.origin !== 'blight' ? s.civs[own]! : null;
  const people = c ? spread(ps, s.pop[id]!, c.tech) : ps.map(() => 0);
  const at = pick.value >= 0 && pick.value < ps.length ? pick.value : ps.findIndex((p) => p.main);
  const base = s.name[id] || g.code;
  const names = worldNames(ps, base);
  const p = ps[at]!;
  const level = c ? levelOf(p, people[at]!, s.dev[id]!, c.tech) : 0;
  const broken = level === 0 && s.ruin[id]! > 0.25 && p.type !== 'giant' && p.type !== 'ringed' && p.type !== 'belt';
  const lost = own >= 0 && !c;
  const W = 340;
  const step = (W - 66) / ps.length;
  return (
    <section>
      <h3>{l.lore.ui.worlds}</h3>
      <div class="worlds">
        <svg viewBox={`0 0 ${W} 92`} role="group" aria-label={l.lore.ui.worlds}>
          <circle cx="-34" cy="46" r="74" fill={STAR_TINT[g.cls]} />
          <circle cx="-34" cy="46" r="82" fill="none" stroke={STAR_TINT[g.cls]} stroke-opacity=".35" stroke-width="2" />
          {ps.map((q, i) => {
            const x = 60 + step * (i + 0.5);
            const r = q.size * Math.min(21, step * 0.52);
            const [a, b] = LOOK[q.type];
            return (
              <g key={i} class={i === at ? 'world on' : 'world'} role="button" tabIndex={0} aria-pressed={i === at} aria-label={`${names[i] || l.lore.planets[q.type]}, ${l.lore.planets[q.type]}`} onClick={() => (pick.value = i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick.value = i; } }}>
                <rect x={x - step / 2} y="0" width={step} height="92" fill="transparent" />
                {q.type === 'belt' ? (
                  Array.from({ length: 11 }, (_, j) => <circle key={j} cx={x + Math.sin(j * 2.3 + q.tint * 9) * 4.5} cy={8 + j * 7.6} r={1.2 + ((j * 7) % 3) * 0.7} fill={j % 2 ? a : b} />)
                ) : (
                  <>
                    <clipPath id={`w${id}-${i}`}><circle cx={x} cy="46" r={r} /></clipPath>
                    <circle cx={x} cy="46" r={r} fill={a} />
                    <g clip-path={`url(#w${id}-${i})`}>
                      {(q.type === 'giant' || q.type === 'ringed') && [-0.55, -0.1, 0.42].map((y, j) => <rect key={j} x={x - r} y={46 + y * r} width={r * 2} height={r * (0.16 + ((j + q.tint) % 1) * 0.12)} fill={b} />)}
                      {(q.type === 'garden' || q.type === 'ocean' || q.type === 'desert' || q.type === 'lava') && <path d={`M${x - r} ${46 + r * 0.1}q${r * 0.6} ${-r * (0.7 + q.tint * 0.5)} ${r * 1.1} ${-r * 0.1}t${r} ${-r * 0.3}v${r * 0.55}q${-r * 0.7} ${r * 0.5} ${-r * 1.2} ${r * 0.1}t${-r} ${r * 0.2}z`} fill={b} />}
                      <circle cx={x + r * 0.62} cy="46" r={r * 1.18} fill="none" stroke={INKDARK} stroke-opacity=".3" stroke-width={r * 0.62} />
                    </g>
                    {q.type === 'ringed' && <ellipse cx={x} cy="46" rx={r * 1.62} ry={r * 0.36} fill="none" stroke={a} stroke-width="2.4" transform={`rotate(-16 ${x} 46)`} />}
                  </>
                )}
                {people[i]! > 0.02 && <circle cx={x} cy="82" r={Math.min(4.5, 1.8 + Math.sqrt(people[i]!) * 0.8)} fill={c ? mixHex(inkOf(c), PAPER, 0.15) : PAPER} />}
              </g>
            );
          })}
        </svg>
        <p>
          <b>{names[at] || l.lore.planets[p.type]}</b>
          <span>{[names[at] ? l.lore.planets[p.type] : '', p.type === 'belt' ? '' : l.lore.moons(p.moons)].filter(Boolean).join(', ')}</span>
          {people[at]! > 0.004 && <span>{l.people(people[at]!)}</span>}
          <strong>{lost ? l.lore.ui.overrun : broken ? l.lore.ui.inRuins : p.type === 'belt' ? l.lore.ui.mines[level] : l.lore.levels[level]}</strong>
          {!lost && !broken && <em>{p.type === 'belt' && level ? l.lore.ui.minesText : l.lore.levelText[level]}{level > 1 && c && p.type !== 'belt' ? ` ${l.lore.styles[styleOf(s.civs, own)]}` : ''}</em>}
        </p>
        {!noGl.value && (there && planet.value >= 0 ? <button type="button" onClick={() => (planet.value = -1)}>{l.lore.ui.stepBack}</button> : <button type="button" onClick={() => visit(id, at)}>{l.lore.ui.closer}</button>)}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ a war

export function War({ e }: { e: Ev }): JSX.Element | null {
  const l = L.value;
  const u = l.lore.ui;
  const t = active.value;
  const w = warOf(t, e, Math.max(slow.value, e.t));
  if (!w) return null;
  const count = (side: number, capital: boolean) => w.strikes.filter((x) => x.side === side && x.capital === capital).length;
  const years = Math.max(1, Math.round((w.to - w.from) / TPY));
  const lead = [0, 1].map((k) => t.now.civs[w.sides[k as 0 | 1][0]!]!);
  return (
    <section class="war">
      <h3>{u.warTitle}</h3>
      <p class="hint">{w.end ? u.warLasted(years) : u.warOn(years)}</p>
      <div class="sides">
        {([0, 1] as const).map((k) => (
          <div key={k}>
            {w.sides[k].map((c) => <CivLink key={c} id={c} />)}
          </div>
        ))}
      </div>
      {w.strikes.length ? <Front w={w} inks={lead.map(inkFill) as [string, string]} /> : <p class="hint">{u.noFights}</p>}
      {w.strikes.length > 0 && (
        <dl class="tally">
          <dt>{u.worldsTaken}</dt><dd>{count(0, false) + count(0, true)}</dd><dd>{count(1, false) + count(1, true)}</dd>
          <dt>{u.capitalsTaken}</dt><dd>{count(0, true)}</dd><dd>{count(1, true)}</dd>
        </dl>
      )}
    </section>
  );
}

/** Every world that changed hands, year by year: one side above the line, the other below. */
function Front({ w, inks }: { w: WarStory; inks: [string, string] }): JSX.Element {
  const W = 340;
  const span = Math.max(1, w.to - w.from);
  const last: Record<string, number> = {};
  return (
    <svg class="front" viewBox={`0 0 ${W} 96`} role="img" aria-label={L.value.lore.ui.warTitle}>
      <line x1="0" x2={W} y1="42" y2="42" stroke={PAPER} stroke-opacity=".5" />
      {w.strikes.map((s) => {
        const x = 9 + ((s.e.t - w.from) / span) * (W - 18);
        const lane = `${s.side}${Math.round(x / 9)}`;
        const k = (last[lane] = (last[lane] ?? -1) + 1);
        const y = 42 + (s.side ? 1 : -1) * (9 + (k % 4) * 9);
        return (
          <g key={s.e.id} role="button" tabIndex={0} aria-label={String(yearOf(s.e.t))} onClick={() => choose({ k: 'ev', id: s.e.id })} onKeyDown={(e) => e.key === 'Enter' && choose({ k: 'ev', id: s.e.id })}>
            {s.capital ? <path d={`M${x} ${y - 7}l2 4.6 5 .4-3.8 3.3 1.2 4.9-4.4-2.6-4.4 2.6 1.2-4.9-3.8-3.3 5-.4z`} fill={inks[s.side]} stroke={PAPER} stroke-width=".8" /> : <rect x={x - 3.5} y={y - 3.5} width="7" height="7" fill={inks[s.side]} />}
          </g>
        );
      })}
      <text x="0" y="94">{yearOf(w.from)}</text>
      <text x={W} y="94" text-anchor="end">{yearOf(w.to)}</text>
    </svg>
  );
}

// ------------------------------------------------------------------ a faith

export function FaithCard({ id }: { id: number }): JSX.Element | null {
  const l = L.value;
  const u = l.lore.ui;
  const t = active.value;
  const { s, at } = state.value;
  const f = t.now.faiths[id];
  if (!f) return null;
  let worlds = 0;
  let all = 0;
  for (let i = 0; i < s.faith.length; i++)
    if (s.owner[i]! >= 0 && s.civs[s.owner[i]!]!.origin !== 'blight') {
      all++;
      if (s.faith[i] === id) worlds++;
    }
  const states = s.live.filter((c) => s.civs[c]!.faith === id);
  const kids = t.now.faiths.filter((x) => x.parent === id && x.born <= at);
  const mine: Ev[] = [];
  const src = t.log;
  for (let i = t.after(at) - 1; i >= 0 && mine.length < 14; i--) {
    const e = src[i]!;
    if ((e.kind === 'adopt' || e.kind === 'prophet' || e.kind === 'schism') && (e.p.faith === f.name || e.p.old === f.name)) mine.push(e);
    else if (e.kind === 'war' && e.p.why === 'faith' && e.because.includes(f.ev)) mine.push(e);
  }
  const link = (x: number) => <button type="button" class="as-text" onClick={() => choose({ k: 'faith', id: x })}>{l.faith(t.now.faiths[x]!.name)}</button>;
  return (
    <article class="faith-card">
      <header class="flag" style={{ '--ink': inkOf({ ink: f.ink } as Civ) }}>
        <h2>{l.faith(f.name)}</h2>
        <p>{yearOf(f.born)}, {t.now.name[f.home]}</p>
      </header>
      <blockquote>{l.lore.tenets[tenetOf(t.world.seed, id)]}</blockquote>
      <p class="prose">{l.lore.practices[practiceOf(t.world.seed, id)]}</p>
      <dl class="facts">
        <Fact name={u.followers}><b>{worlds}</b> / {all}</Fact>
        <Fact name={u.holy}><button type="button" class="as-text" onClick={() => choose({ k: 'sys', id: f.home })}>{t.now.name[f.home]}</button></Fact>
        {f.parent >= 0 && <Fact name={u.splitFrom}>{link(f.parent)}</Fact>}
        {kids.length > 0 && <Fact name={u.splits}>{kids.map((k, i) => <span key={k.id}>{i > 0 && ', '}{link(k.id)}</span>)}</Fact>}
      </dl>
      <dl class="ties wide">
        <dt>{u.states}</dt>
        <dd>{states.length ? states.map((c) => <CivLink key={c} id={c} />) : worlds ? u.noStates : u.lostFaith}</dd>
      </dl>
      <section>
        <h3>{l.ui.chronicle}</h3>
        {mine.map((e) => <Row key={e.id} e={e} />)}
      </section>
    </article>
  );
}
