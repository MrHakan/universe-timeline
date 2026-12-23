import type { Galaxy } from '../sim/galaxy';

/** Most corners a tile can have. */
export const CORNERS = 28;

/**
 * One tile per star: the ground closer to it than to any other star, but no further than a set reach.
 * Edges remember which neighbour they face, or -1 for open space.
 */
export interface Cells {
  /** x, z, neighbour, distance from the star to the edge that starts at this corner. CORNERS per star. */
  data: Float32Array;
  count: Uint8Array;
  reach: number;
  /** Which tile covers a point of the map, or -1. */
  at(x: number, z: number): number;
}
const GRID = 260;
const SPAN = 118;

const GAP = 0.13;

export const makeCells = (g: Galaxy): Cells => {
  const n = g.stars.length;
  const reach = g.spacing * 0.76;
  const data = new Float32Array(n * CORNERS * 4);
  const count = new Uint8Array(n);
  const ROUND = 18;
  const polys: { x: number; z: number; e: number }[][] = [];
  for (let i = 0; i < n; i++) {
    const s = g.stars[i]!;
    let poly: { x: number; z: number; e: number }[] = [];
    for (let k = 0; k < ROUND; k++) {
      const a = (-k / ROUND) * Math.PI * 2;
      poly.push({ x: Math.cos(a) * reach, z: Math.sin(a) * reach, e: -1 });
    }
    const near = g.stars
      .map((o, j) => ({ j, x: o.x - s.x, z: o.z - s.z, d: Math.hypot(o.x - s.x, o.z - s.z) }))
      .filter((o) => o.j !== i && o.d < reach * 2)
      .sort((a, b) => a.d - b.d);
    for (const o of near) {
      const nx = o.x / o.d;
      const nz = o.z / o.d;
      const lim = o.d / 2 - GAP;
      const out: typeof poly = [];
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k]!;
        const b = poly[(k + 1) % poly.length]!;
        const da = a.x * nx + a.z * nz - lim;
        const db = b.x * nx + b.z * nz - lim;
        const cut = () => {
          const u = da / (da - db);
          return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u };
        };
        if (da <= 0) {
          out.push(a);
          if (db > 0) out.push({ ...cut(), e: o.j });
        } else if (db <= 0) out.push({ ...cut(), e: a.e });
      }
      if (out.length > 2) poly = out;
    }
    polys.push(poly);
  }
  const touch = polys.map((q) => new Set(q.map((c) => c.e)));
  for (let i = 0; i < n; i++) {
    const s = g.stars[i]!;
    let poly = polys[i]!;
    // Where three tiles almost meet, stretch each to the point between them, or the map shows cracks.
    // That point is equally far from all three stars, so every tile makes the same decision.
    for (let k = 0; k < poly.length; k++) {
      const a = poly[(k - 1 + poly.length) % poly.length]!;
      if (poly[k]!.e >= 0 || a.e < 0) continue;
      let m = k;
      let steps = 0;
      while (poly[m]!.e < 0 && steps++ < poly.length) m = (m + 1) % poly.length;
      const b = poly[m]!;
      if (b.e < 0 || b.e === a.e) continue;
      // The two neighbours must touch each other as well, or only this tile would grow, into a spike.
      if (!touch[a.e]!.has(b.e) || !touch[b.e]!.has(a.e)) continue;
      const line = (e: number) => {
        const o = g.stars[e]!;
        const d = Math.hypot(o.x - s.x, o.z - s.z);
        return { nx: (o.x - s.x) / d, nz: (o.z - s.z) / d, l: d / 2 - GAP };
      };
      const p = line(a.e);
      const q = line(b.e);
      const det = p.nx * q.nz - p.nz * q.nx;
      if (Math.abs(det) < 0.15) continue;
      const x = (p.l * q.nz - q.l * p.nz) / det;
      const z = (p.nx * q.l - q.nx * p.l) / det;
      if (Math.hypot(x, z) > reach * 1.32) continue;
      // The point has to lie in the direction of the open stretch it is meant to close.
      const from = poly[k]!;
      const turn = Math.sign(from.x * poly[(k + 1) % poly.length]!.z - from.z * poly[(k + 1) % poly.length]!.x);
      if ((from.x * z - from.z * x) * turn < 0 || (x * b.z - z * b.x) * turn < 0) continue;
      const kept: typeof poly = [];
      for (let i2 = 0, j = m; i2 < poly.length; i2++, j = (j + 1) % poly.length) {
        if (j === k) break;
        kept.push(j === m ? { x, z, e: b.e } : poly[j]!);
      }
      poly = kept;
      k = -1;
    }
    // Drop corners that landed on top of each other.
    poly = poly.filter((p, k) => {
      const q = poly[(k + 1) % poly.length]!;
      return Math.hypot(p.x - q.x, p.z - q.z) > 0.02;
    });
    if (poly.length > CORNERS) poly.length = CORNERS;
    count[i] = poly.length;
    for (let k = 0; k < CORNERS; k++) {
      const p = poly[Math.min(k, poly.length - 1)]!;
      const q = k < poly.length - 1 ? poly[k + 1]! : poly[0]!;
      const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      const at = (i * CORNERS + k) * 4;
      // Spare corners collapse onto the first one, so their triangles have no area.
      const c = k < poly.length ? p : poly[0]!;
      data[at] = c.x;
      data[at + 1] = c.z;
      data[at + 2] = k < poly.length ? p.e : -1;
      data[at + 3] = Math.abs(p.x * q.z - p.z * q.x) / len;
    }
  }
  // A coarse picture of the tiles, so that asking what is where costs nothing.
  const grid = new Int16Array(GRID * GRID).fill(-1);
  for (let r = 0; r < GRID; r++)
    for (let c = 0; c < GRID; c++) {
      const x = ((c + 0.5) / GRID) * SPAN * 2 - SPAN;
      const z = ((r + 0.5) / GRID) * SPAN * 2 - SPAN;
      let d = reach * reach;
      for (let i = 0; i < n; i++) {
        const q = (g.stars[i]!.x - x) ** 2 + (g.stars[i]!.z - z) ** 2;
        if (q < d) {
          d = q;
          grid[r * GRID + c] = i;
        }
      }
    }
  const at = (x: number, z: number): number => {
    const c = Math.floor(((x + SPAN) / (SPAN * 2)) * GRID);
    const r = Math.floor(((z + SPAN) / (SPAN * 2)) * GRID);
    return c < 0 || r < 0 || c >= GRID || r >= GRID ? -1 : grid[r * GRID + c]!;
  };
  return { data, count, reach, at };
};
