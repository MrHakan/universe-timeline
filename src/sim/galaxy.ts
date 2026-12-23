import { clamp, cos, hash, Rng, sin } from './rng';

export type Temper = 'calm' | 'balanced' | 'volatile' | 'chaos';
export interface Settings {
  seed: string;
  stars: number;
  civs: number;
  temper: Temper;
}

/** O B A F G K M, hottest first. */
export type StarClass = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Star {
  x: number;
  z: number;
  cls: StarClass;
  /** 0–1: how many people the worlds here can feed. */
  hab: number;
  /** 0–1: what there is to dig up. */
  rich: number;
  /** Catalogue number used until somebody settles and gives it a name. */
  code: string;
  site: boolean;
}

export interface Galaxy {
  radius: number;
  spacing: number;
  stars: Star[];
  /** Neighbours along fold lanes. */
  lanes: number[][];
  /** Lane hops from every star to every other, as far as 255. */
  arms: number;
}

const RADIUS = 100;

/** Spiral arms with a hollow centre, thrown like darts with a minimum spacing. */
export const makeGalaxy = (seed: number, count: number): Galaxy => {
  const r = new Rng(hash(seed, 11));
  const arms = 2 + r.int(4);
  const twist = r.range(0.026, 0.044) * (r.next() < 0.5 ? -1 : 1);
  const phase = r.range(0, 6.28);
  const spread = arms > 3 ? 0.62 : 0.85;
  const pts: { x: number; z: number }[] = [];
  let spacing = Math.sqrt((RADIUS * RADIUS * 3.1) / count) * 0.86;
  const wanted = spacing;
  for (let tries = 0; pts.length < count; tries++) {
    if (tries > 6000) {
      tries = 0;
      spacing *= 0.94;
    }
    // Uniform over the disc, then kept or thrown away by how close it falls to an arm.
    const rad = Math.sqrt(r.next()) * RADIUS;
    if (rad < 13) continue;
    const ang = r.range(0, 6.283185307179586);
    const step = 6.283185307179586 / arms;
    let off = ang - phase - rad * twist;
    off -= Math.floor(off / step + 0.5) * step;
    const width = spread * (0.45 + 22 / rad);
    const near = 1 - Math.min(1, Math.abs(off) / width);
    if (r.next() > 0.05 + near * near * 1.2 - (rad / RADIUS) * 0.12) continue;
    const x = Math.round(cos(ang) * rad * 1000) / 1000;
    const z = Math.round(sin(ang) * rad * 1000) / 1000;
    if (pts.some((p) => (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < spacing * spacing)) continue;
    pts.push({ x, z });
  }
  pts.sort((a, b) => a.x * a.x + a.z * a.z - (b.x * b.x + b.z * b.z));

  const codes = new Set<string>();
  const stars: Star[] = pts.map((p) => {
    const u = r.next();
    const cls = (u < 0.02 ? 0 : u < 0.08 ? 1 : u < 0.18 ? 2 : u < 0.33 ? 3 : u < 0.56 ? 4 : u < 0.8 ? 5 : 6) as StarClass;
    const mild = [0.05, 0.15, 0.4, 0.75, 1, 0.85, 0.5][cls]!;
    let code = '';
    do code = `${'ABDEGHKLMNPRSTVZ'[r.int(16)]}${'ABDEGHKLMNPRSTVZ'[r.int(16)]} ${100 + r.int(900)}`;
    while (codes.has(code));
    codes.add(code);
    return { ...p, cls, hab: clamp(mild * r.range(0.55, 1.15) + r.bell() * 0.1, 0.06, 1), rich: clamp(0.5 + r.bell() * 0.55, 0.05, 1), code, site: false };
  });

  // Precursor sites sit on poor worlds that nobody settles first.
  const sites = Math.max(3, Math.round(count / 32));
  const poor = stars.map((s, i) => ({ i, k: s.hab + r.next() * 0.5 })).sort((a, b) => a.k - b.k || a.i - b.i);
  for (const { i } of poor.slice(0, sites)) stars[i]!.site = true;

  return { radius: RADIUS, spacing: wanted, stars, lanes: makeLanes(stars), arms };
};

/** Gabriel graph: join two stars when no third star lies inside the circle between them. */
const makeLanes = (s: Star[]): number[][] => {
  const n = s.length;
  const lanes: number[][] = s.map(() => []);
  const d2 = (a: number, b: number) => (s[a]!.x - s[b]!.x) ** 2 + (s[a]!.z - s[b]!.z) ** 2;
  const group = s.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i]!)));
  const join = (a: number, b: number) => {
    lanes[a]!.push(b);
    lanes[b]!.push(a);
    group[root(a)] = root(b);
  };
  const limit = ((RADIUS * RADIUS * 3.1) / n) * 5.2;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++) {
      const d = d2(a, b);
      if (d > limit) continue;
      const mx = (s[a]!.x + s[b]!.x) / 2;
      const mz = (s[a]!.z + s[b]!.z) / 2;
      let clear = true;
      for (let c = 0; c < n && clear; c++)
        if (c !== a && c !== b && (s[c]!.x - mx) ** 2 + (s[c]!.z - mz) ** 2 < d / 4 - 1e-6) clear = false;
      if (clear) join(a, b);
    }
  // Bridge whatever is still cut off by the shortest possible lane.
  for (;;) {
    let best = Infinity;
    let pa = -1;
    let pb = -1;
    for (let a = 0; a < n; a++)
      for (let b = a + 1; b < n; b++)
        if (root(a) !== root(b)) {
          const d = d2(a, b);
          if (d < best) {
            best = d;
            pa = a;
            pb = b;
          }
        }
    if (pa < 0) break;
    join(pa, pb);
  }
  for (const l of lanes) l.sort((a, b) => a - b);
  return lanes;
};
