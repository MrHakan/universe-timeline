import { clamp, cos, hash, Rng, sin, sq } from './rng';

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

/** What a galaxy looks like from outside. The one a link names is always a spiral; its neighbours may be anything. */
export type Shape = 'spiral' | 'barred' | 'elliptical' | 'ring' | 'irregular';

export interface Galaxy {
  shape: Shape;
  radius: number;
  spacing: number;
  stars: Star[];
  /** Neighbours along fold lanes. */
  lanes: number[][];
  arms: number;
}

const RADIUS = 100;

/** Spiral arms with a hollow centre, thrown like darts with a minimum spacing. */
export const makeGalaxy = (seed: number, count: number, shape: Shape = 'spiral'): Galaxy => {
  const r = new Rng(hash(seed, 11));
  const arms = 2 + r.int(4);
  const twist = r.range(0.026, 0.044) * (r.next() < 0.5 ? -1 : 1);
  const phase = r.range(0, 6.28);
  const spread = arms > 3 ? 0.62 : 0.85;
  const clouds = shape === 'irregular' ? Array.from({ length: 5 }, () => ({ x: r.bell() * 62, z: r.bell() * 62, w: r.range(20, 38) })) : [];
  const pts: { x: number; z: number }[] = [];
  let spacing = Math.sqrt((RADIUS * RADIUS * 3.1) / count) * 0.86;
  // The other shapes leave more of the disc empty, so their stars stand closer together.
  if (shape !== 'spiral') spacing *= { barred: 0.66, elliptical: 0.8, ring: 0.76, irregular: 0.7 }[shape];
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
    if (shape === 'spiral') {
      if (r.next() > 0.05 + near * near * 1.2 - (rad / RADIUS) * 0.12) continue;
    } else if (r.next() > densityOf(shape, rad, ang, phase, clouds)) continue;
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

  return { shape, radius: RADIUS, spacing: wanted, stars, lanes: makeLanes(stars), arms };
};

const densityOf = (shape: Shape, rad: number, ang: number, phase: number, clouds: { x: number; z: number; w: number }[]): number => {
  const a = ang - phase;
  const x = cos(a) * rad;
  const z = sin(a) * rad;
  switch (shape) {
    case 'barred': {
      // A straight bar with an arm trailing from either end.
      if (Math.abs(z) < 13 && Math.abs(x) < 52) return 1;
      const turn = 6.283185307179586;
      let near = 0;
      for (const from of [0, turn / 2]) {
        let off = a - from - (rad - 46) * 0.034;
        off -= Math.floor(off / turn + 0.5) * turn;
        near = Math.max(near, 1 - Math.min(1, Math.abs(off) / 0.5));
      }
      return rad > 40 ? near * near * 1.3 - 0.04 : 0;
    }
    case 'elliptical': {
      const e = sq(x / 98) + sq(z / 58);
      return e < 1 ? 1.05 - e * 0.55 : 0;
    }
    case 'ring': {
      const d = Math.abs(rad - 74 - 5 * sin(a * 2));
      return d < 17 ? 1.1 - d / 24 : rad < 25 ? 0.9 : 0;
    }
    default: {
      let v = 0;
      for (const c of clouds) v = Math.max(v, 1.15 - (sq(x - c.x) + sq(z - c.z)) / sq(c.w));
      return v;
    }
  }
};

/** Gabriel graph: join two stars when no third star lies inside the circle between them. */
const makeLanes = (s: Star[]): number[][] => {
  const n = s.length;
  const lanes: number[][] = s.map(() => []);
  const d2 = (a: number, b: number) => sq(s[a]!.x - s[b]!.x) + sq(s[a]!.z - s[b]!.z);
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
        if (c !== a && c !== b && sq(s[c]!.x - mx) + sq(s[c]!.z - mz) < d / 4 - 1e-6) clear = false;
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
