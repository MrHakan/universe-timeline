import type { ComponentChildren, JSX } from 'preact';
import type { Civ } from '../sim/types';
import { plain, type Text } from '../text/piece';
import { DEEP, inkOf, mixHex, PAPER, rgb } from '../view/palette';
import { active, choose, L } from './store';

/** An ink, lightened just enough to read as text on the panel. */
export const inkText = (c: Civ | undefined): string => {
  if (c?.origin === 'blight') return '#ff8f78';
  const ink = inkOf(c);
  let k = 0.12;
  while (k < 0.7 && contrast(mixHex(ink, PAPER, k), DEEP) < 5.6) k += 0.08;
  return mixHex(ink, PAPER, k);
};
const lum = (h: string): number => {
  const [r, g, b] = rgb(h).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
export const inkFill = (c: Civ | undefined): string => (c?.origin === 'blight' ? '#05071a' : inkOf(c));

export function Rich({ text, live = false }: { text: Text; live?: boolean }): JSX.Element {
  const civs = active.value.now.civs;
  return (
    <>
      {text.map((p, i) => {
        if (typeof p === 'string') return p;
        const style = p.k === 'civ' ? { color: inkText(civs[p.id]) } : undefined;
        if (!live) return <b key={i} class={`n-${p.k}`} style={style}>{p.text}</b>;
        return (
          <button key={i} type="button" class={`n-${p.k} as-text`} style={style} onClick={() => p.k !== 'faith' && choose({ k: p.k, id: p.id })}>
            {p.text}
          </button>
        );
      })}
    </>
  );
}
export { plain };

export function Swatch({ civ }: { civ: Civ | undefined }): JSX.Element {
  return <i class="swatch" style={{ background: inkFill(civ) }} aria-hidden="true" />;
}

export function CivLink({ id, full = false }: { id: number; full?: boolean }): JSX.Element {
  const c = active.value.now.civs[id]!;
  return (
    <button type="button" class="civ-link" onClick={() => choose({ k: 'civ', id })}>
      <Swatch civ={c} />
      {full ? L.value.full(c) : L.value.root(c)}
    </button>
  );
}

export function Bar({ value, color, label }: { value: number; color?: string; label: string }): JSX.Element {
  const v = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <span class="bar" role="img" aria-label={`${label}: ${v}%`}>
      <i style={{ width: `${v}%`, background: color ?? PAPER }} />
    </span>
  );
}

export function Fact({ name, children, hint }: { name: string; children: ComponentChildren; hint?: string }): JSX.Element {
  return (
    <div class="fact" title={hint}>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const PATHS = {
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z',
  end: 'M5 5v14l9-7zM15.5 5H18v14h-2.5z',
  back: 'M14.5 5 7.5 12l7 7',
  close: 'M6 6l12 12M18 6 6 18',
  dice: 'M5 5h14v14H5z',
} as const;
export function Icon({ name }: { name: keyof typeof PATHS }): JSX.Element {
  const line = name === 'back' || name === 'close' || name === 'dice';
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill={line ? 'none' : 'currentColor'} stroke={line ? 'currentColor' : 'none'} stroke-width="2.2" stroke-linecap="square">
      <path d={PATHS[name]} />
      {name === 'dice' && <path d="M9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01" stroke-linecap="round" stroke-width="2.6" />}
    </svg>
  );
}

export function Pills<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: { id: T; text: string; hint?: string }[]; onPick: (v: T) => void }): JSX.Element {
  return (
    <div class="pills" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" title={o.hint} aria-pressed={value === o.id} onClick={() => onPick(o.id)}>
          {o.text}
        </button>
      ))}
    </div>
  );
}
