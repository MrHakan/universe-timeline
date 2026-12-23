import * as THREE from 'three';
import { fuse } from './models';

type G = THREE.BufferGeometry;
const T = THREE;
const PI = Math.PI;
/** Fewer corners for the many small copies on the map. */
let fine = true;
const n = (many: number, few: number): number => (fine ? many : Math.min(many, few));
const box = (x: number, y: number, z: number, at: [number, number, number] = [0, y / 2, 0], turn = 0): [G, (g: G) => unknown, (g: G) => unknown] => [new T.BoxGeometry(x, y, z), (g) => g.translate(...at), (g) => g.rotateY(turn)];
const tube = (r0: number, r1: number, h: number, sides: number, y = h / 2, x = 0, z = 0): [G, (g: G) => unknown] => [new T.CylinderGeometry(r0, r1, h, n(sides, 6), 1, !fine && r0 < 0.12), (g) => g.translate(x, y, z)];
const cone = (r: number, h: number, sides: number, y = h / 2, x = 0, z = 0): [G, (g: G) => unknown] => [new T.ConeGeometry(r, h, n(sides, 5), 1, !fine), (g) => g.translate(x, y, z)];
const ball = (r: number, y: number, x = 0, z = 0, d = 1): [G, (g: G) => unknown] => [new T.IcosahedronGeometry(r, n(d, 0)), (g) => g.translate(x, y, z)];
const dome = (r: number, x = 0, z = 0, y = 0): [G, (g: G) => unknown] => [new T.SphereGeometry(r, n(12, 7), n(6, 2), 0, PI * 2, 0, PI / 2), (g) => g.translate(x, y, z)];
const arch = (r: number, t: number, turn = 0, x = 0): [G, (g: G) => unknown] => [new T.TorusGeometry(r, t, n(5, 3), n(12, 6), PI), (g) => g.rotateY(turn).translate(x, 0, 0)];
const shard = (r: number, h: number, lean: number, turn: number, x = 0): [G, (g: G) => unknown] => [new T.OctahedronGeometry(1), (g) => g.scale(r, h / 2, r).translate(0, h * 0.42, 0).rotateZ(lean).rotateY(turn).translate(x, 0, 0)];

/**
 * Twelve ways to build. A people keeps its own wherever it settles, so a conquered province can still be
 * told by its skyline. Each way has a cottage, a block, a tower and a landmark, about one unit wide.
 */
const STYLES: (() => G[])[] = [
  // needles
  () => [fuse(cone(0.3, 0.9, 5), tube(0.36, 0.4, 0.2, 6)), fuse(cone(0.24, 1.7, 5), cone(0.17, 1.1, 5, 0.55, 0.35, 0.1), cone(0.14, 0.9, 5, 0.45, -0.28, 0.22)), fuse(cone(0.22, 3, 6), [new T.TorusGeometry(0.3, 0.05, 5, 12), (g) => g.rotateX(PI / 2).translate(0, 1.1, 0)]), fuse(cone(0.34, 4.6, 6), cone(0.16, 2.2, 5, 1.1, 0.5), cone(0.16, 2.2, 5, 1.1, -0.5), cone(0.16, 2.2, 5, 1.1, 0, 0.5), [new T.TorusGeometry(0.62, 0.07, 5, 16), (g) => g.rotateX(PI / 2).translate(0, 1.5, 0)])],
  // domes
  () => [fuse(dome(0.42)), fuse(dome(0.55), dome(0.3, 0.62, 0.1), tube(0.08, 0.08, 0.5, 6, 0.12, 0.3)), fuse(tube(0.42, 0.42, 1, 12), dome(0.46, 0, 0, 1)), fuse(dome(1.05), dome(0.5, 1.1, 0.3), dome(0.45, -0.9, 0.7), tube(0.05, 0.05, 1.8, 5, 1.5))],
  // steps
  () => [fuse(box(0.7, 0.3, 0.7), box(0.42, 0.3, 0.42, [0, 0.45, 0])), fuse(box(0.95, 0.35, 0.95), box(0.66, 0.35, 0.66, [0, 0.52, 0]), box(0.38, 0.35, 0.38, [0, 0.87, 0])), fuse(box(0.8, 0.6, 0.8), box(0.62, 0.6, 0.62, [0, 0.9, 0]), box(0.44, 0.6, 0.44, [0, 1.5, 0]), box(0.24, 0.6, 0.24, [0, 2.1, 0])), fuse(box(1.9, 0.5, 1.9), box(1.45, 0.5, 1.45, [0, 0.75, 0]), box(1.0, 0.5, 1.0, [0, 1.25, 0]), box(0.6, 0.5, 0.6, [0, 1.75, 0]), cone(0.3, 0.8, 4, 2.4))],
  // columns, six-sided
  () => [fuse(tube(0.32, 0.32, 0.6, 6)), fuse(tube(0.27, 0.27, 1.1, 6), tube(0.27, 0.27, 0.7, 6, 0.35, 0.47), tube(0.27, 0.27, 0.5, 6, 0.25, 0.23, 0.41)), fuse(tube(0.27, 0.27, 2.3, 6), tube(0.27, 0.27, 1.6, 6, 0.8, 0.47), tube(0.27, 0.27, 1.1, 6, 0.55, 0.23, 0.41)), fuse(...[0, 1, 2, 3, 4, 5].map((i) => tube(0.32, 0.32, 1.2 + i * 0.4, 6, 0.6 + i * 0.2, Math.cos((i * PI) / 3) * 0.56, Math.sin((i * PI) / 3) * 0.56)), tube(0.32, 0.32, 3.9, 6))],
  // arches
  () => [fuse(arch(0.36, 0.09), box(0.5, 0.12, 0.3)), fuse(arch(0.5, 0.1), arch(0.5, 0.1, PI / 2)), fuse(box(0.22, 1.9, 0.3, [0.36, 0.95, 0]), box(0.22, 1.9, 0.3, [-0.36, 0.95, 0]), [new T.TorusGeometry(0.36, 0.13, 5, 12, PI), (g) => g.translate(0, 1.9, 0)]), fuse(arch(1.1, 0.14), arch(0.82, 0.12, PI / 2), arch(0.55, 0.1, PI / 4), tube(0.08, 0.14, 2.4, 6))],
  // crystals
  () => [fuse(shard(0.24, 0.9, 0.2, 0)), fuse(shard(0.24, 1.5, 0.1, 0), shard(0.18, 1.1, 0.5, 1, 0.2), shard(0.16, 0.9, 0.55, 3.4, -0.15)), fuse(shard(0.28, 2.7, 0.06, 0.4), shard(0.18, 1.5, 0.45, 2)), fuse(shard(0.42, 4.2, 0.04, 0), ...[0, 1, 2, 3, 4].map((i) => shard(0.24, 2.2, 0.5, i * 1.257)))],
  // pods on stilts
  () => [fuse(ball(0.3, 0.6), tube(0.05, 0.05, 0.5, 4)), fuse(ball(0.34, 1), tube(0.05, 0.05, 0.9, 4), ball(0.24, 0.65, 0.5), tube(0.04, 0.04, 0.55, 4, 0.27, 0.5)), fuse(tube(0.07, 0.1, 2.2, 5), ball(0.34, 2.2), ball(0.26, 1.4, 0.3), ball(0.24, 0.9, -0.28)), fuse(ball(0.7, 2.4), ...[0, 1, 2, 3].map((i): [G, (g: G) => unknown] => [new T.CylinderGeometry(0.06, 0.06, 2.4, 4), (g) => g.rotateZ(0.32).translate(0.72, 1.1, 0).rotateY((i * PI) / 2)]), [new T.TorusGeometry(1.0, 0.08, 5, 18), (g) => g.rotateX(PI / 2).translate(0, 2.3, 0)])],
  // slabs and bridges
  () => [fuse(box(0.6, 0.5, 0.2)), fuse(box(0.7, 1.1, 0.18, [0, 0.55, 0.2]), box(0.7, 0.8, 0.18, [0, 0.4, -0.22]), box(0.2, 0.1, 0.4, [0, 0.6, 0])), fuse(box(0.6, 2.4, 0.18, [0, 1.2, 0]), box(0.18, 1.8, 0.6, [0.3, 0.9, 0.2])), fuse(box(0.3, 3.2, 0.9, [0.55, 1.6, 0]), box(0.3, 3.6, 0.9, [-0.55, 1.8, 0]), box(1.3, 0.24, 0.6, [0, 2.6, 0]), box(1.3, 0.2, 0.5, [0, 1.4, 0]))],
  // parasols
  () => [fuse(tube(0.07, 0.09, 0.5, 5), tube(0.4, 0.3, 0.12, 9, 0.55)), fuse(tube(0.07, 0.09, 1, 5), tube(0.48, 0.36, 0.14, 9, 1.05), tube(0.05, 0.05, 0.6, 5, 0.3, 0.45), tube(0.3, 0.22, 0.1, 9, 0.62, 0.45)), fuse(tube(0.09, 0.12, 2.3, 6), tube(0.52, 0.4, 0.14, 10, 1.0), tube(0.44, 0.34, 0.14, 10, 1.7), tube(0.3, 0.2, 0.14, 10, 2.35)), fuse(tube(0.14, 0.2, 3.2, 7), tube(1.05, 0.8, 0.18, 14, 1.6), tube(0.8, 0.6, 0.18, 14, 2.5), tube(0.5, 0.34, 0.18, 14, 3.25))],
  // turning towers
  () => [fuse(...[0, 1, 2].map((i) => box(0.52, 0.18, 0.52, [0, 0.09 + i * 0.2, 0], i * 0.3))), fuse(...[0, 1, 2, 3, 4, 5].map((i) => box(0.56, 0.17, 0.56, [0, 0.09 + i * 0.2, 0], i * 0.24))), fuse(...Array.from({ length: 12 }, (_, i) => box(0.5 - i * 0.02, 0.18, 0.5 - i * 0.02, [0, 0.09 + i * 0.2, 0], i * 0.2))), fuse(...Array.from({ length: 17 }, (_, i) => box(0.95 - i * 0.04, 0.2, 0.95 - i * 0.04, [0, 0.1 + i * 0.22, 0], i * 0.17)))],
  // pyramids
  () => [fuse(cone(0.45, 0.55, 4)), fuse(cone(0.62, 0.9, 4), cone(0.3, 0.45, 4, 0.22, 0.6, 0.3)), fuse(cone(0.5, 2.1, 4), box(0.8, 0.2, 0.8)), fuse(cone(1.35, 2.0, 4), [new T.OctahedronGeometry(0.34), (g) => g.translate(0, 2.6, 0)], cone(0.4, 0.6, 4, 0.3, 1.2, 0.8), cone(0.4, 0.6, 4, 0.3, -1.2, 0.8))],
  // sails
  () => [fuse([new T.ConeGeometry(0.42, 1, 8, 1, true, 0, PI), (g) => g.translate(0, 0.5, 0)]), fuse([new T.ConeGeometry(0.5, 1.6, 8, 1, true, 0, PI), (g) => g.translate(0, 0.8, 0)], [new T.ConeGeometry(0.36, 1.1, 8, 1, true, PI, PI), (g) => g.translate(0.1, 0.55, -0.15)]), fuse([new T.ConeGeometry(0.5, 2.8, 10, 1, true, 0, PI * 0.9), (g) => g.translate(0, 1.4, 0)], tube(0.04, 0.04, 2.9, 4)), fuse(...[0, 1, 2].map((i): [G, (g: G) => unknown] => [new T.ConeGeometry(0.75, 3.6 - i * 0.8, 10, 1, true, 0, PI * 0.8), (g) => g.translate(0, 1.8 - i * 0.4, 0).rotateY(i * 2.1)]), tube(0.06, 0.06, 4, 5))],
];
export const STYLE_COUNT = STYLES.length;

const made: (G[] | undefined)[] = [];
export const buildings = (style: number): G[] => (made[style] ??= STYLES[style]!());
export const isBuilding = (g: G): boolean => made.some((x) => x?.includes(g));

/** Rafts under cities at sea, and platforms under those that float in the clouds. */
let raftMade: G | null = null;
export const raft = (): G => (raftMade ??= fuse([new T.CylinderGeometry(1, 0.82, 0.16, 12), (g) => g.translate(0, -0.05, 0)]));

/** A small skyline for the map: one people's houses, packed into a single model. */
const skylines: (G | undefined)[] = [];
export const skyline = (style: number, size: 0 | 1 | 2): G => {
  const i = style * 3 + size;
  return (skylines[i] ??= (() => {
    fine = false;
    const b = STYLES[style]!();
    fine = true;
    const plan: [number, number, number, number][] =
      size === 0 ? [[0, 0, 0, 0.9], [0, 0.8, 0.3, 0.7], [0, -0.6, 0.55, 0.75]]
      : size === 1 ? [[1, 0, 0, 1], [0, 0.95, 0.35, 0.9], [0, -0.8, 0.6, 0.85], [2, -0.35, -0.75, 0.75], [0, 0.6, -0.8, 0.8]]
      : [[3, 0, 0, 0.8], [2, 1.15, 0.2, 0.85], [2, -1.05, 0.45, 0.8], [1, 0.5, 1.15, 0.9], [1, -0.55, -1.1, 0.95], [0, 1.0, -0.95, 0.9], [0, -1.35, -0.5, 0.9], [0, -0.5, 1.4, 0.85]];
    return fuse(...plan.map(([k, x, z, s], j): [G, (g: G) => unknown] => [b[k]!.clone(), (g) => g.scale(s, s, s).rotateY(j * 1.3).translate(x, 0, z)]));
  })());
};

// ------------------------------------------------------------------ where there is ground to build on

/** The planet shader's noise, once more in JavaScript, so that cities stand on the continents that are drawn. */
const fr = (v: number) => v - Math.floor(v);
const h3 = (x: number, y: number, z: number): number => {
  x = fr(x * 0.1031);
  y = fr(y * 0.1031);
  z = fr(z * 0.1031);
  const d = x * (z + 31.32) + y * (y + 31.32) + z * (x + 31.32);
  x += d;
  y += d;
  z += d;
  return fr((x + y) * z);
};
const vn = (x: number, y: number, z: number): number => {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const s = (v: number) => v * v * (3 - 2 * v);
  const [u, v, w] = [s(x - i), s(y - j), s(z - k)];
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(
    mix(mix(h3(i, j, k), h3(i + 1, j, k), u), mix(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v),
    mix(mix(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), mix(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v),
    w,
  );
};
export const fbm = (x: number, y: number, z: number): number => {
  let a = 0.5;
  let s = 0;
  for (let i = 0; i < 5; i++) {
    s += a * vn(x, y, z);
    x = x * 2.03 + 11.7;
    y = y * 2.03 + 11.7;
    z = z * 2.03 + 11.7;
    a *= 0.5;
  }
  return s;
};
/** Height above the sea at a point of the unit sphere, for worlds that have one. */
export const landAt = (type: string, seed: number, n: THREE.Vector3): number => {
  if (type !== 'garden' && type !== 'ocean') return 1;
  const o = seed * 37;
  const [x, y, z] = [n.x + o, n.y + o, n.z + o];
  const sea = type === 'ocean' ? 0.615 : 0.47 + 0.07 * Math.sin(seed * 40);
  return fbm(x * 1.7, y * 1.7, z * 1.7) + 0.28 * (fbm(x * 5, y * 5, z * 5) - 0.5) - sea;
};
