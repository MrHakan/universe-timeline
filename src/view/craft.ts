import * as THREE from 'three';
import { fuse } from './models';

type G = THREE.BufferGeometry;
type Part = [G, ...((g: G) => unknown)[]];
const T = THREE;
const PI = Math.PI;
const box = (x: number, y: number, z: number) => new T.BoxGeometry(x, y, z);
const tube = (r0: number, r1: number, h: number, n = 8, open = false) => new T.CylinderGeometry(r0, r1, h, n, 1, open);
const ball = (r: number, d = 1) => new T.IcosahedronGeometry(r, d);
const hoop = (r: number, t: number, n = 20, arc = PI * 2) => new T.TorusGeometry(r, t, 5, n, arc);
const cone = (r: number, h: number, n = 6) => new T.ConeGeometry(r, h, n);
const to = (x: number, y: number, z: number) => (g: G) => g.translate(x, y, z);
const rx = (a: number) => (g: G) => g.rotateX(a);
const ry = (a: number) => (g: G) => g.rotateY(a);
const rz = (a: number) => (g: G) => g.rotateZ(a);
const each = (n: number, f: (i: number, a: number) => Part): Part[] => Array.from({ length: n }, (_, i) => f(i, (i / n) * PI * 2));
/** An open bowl, mouth towards +y. */
const dish = (r: number) => new T.SphereGeometry(r, 12, 5, 0, PI * 2, PI * 0.62, PI * 0.38);

const lazy = (list: (() => G)[]) => {
  const made: (G | undefined)[] = [];
  return { count: list.length, get: (i: number): G => (made[i % list.length] ??= list[i % list.length]!()), has: (g: G) => made.includes(g) };
};

/** Things that circle a world. All about one and a half units across. */
export const satellites = lazy([
  () => fuse([box(0.34, 0.34, 0.5)], [box(1.6, 0.04, 0.38)], [cone(0.12, 0.3), to(0, 0.32, 0)]),
  () => fuse([dish(0.55), to(0, 0.45, 0)], [tube(0.05, 0.05, 0.7), to(0, 0.05, 0)], [box(0.3, 0.3, 0.3), to(0, -0.35, 0)], [box(1.0, 0.04, 0.22), to(0, -0.35, 0)]),
  () => fuse([hoop(0.55, 0.07), rx(PI / 2)], [ball(0.2)], [box(1.05, 0.05, 0.05)], [box(0.05, 0.05, 1.05)]),
  () => fuse([box(0.36, 0.36, 0.36)], ...each(4, (_, a) => [box(0.62, 0.03, 0.4), to(0.55, 0, 0), ry(a)])),
  () => fuse([tube(0.24, 0.24, 1.0, 10), rx(PI / 2)], [tube(0.34, 0.26, 0.18, 10), rx(PI / 2), to(0, 0, 0.55)], [box(1.3, 0.03, 0.32), to(0, 0, -0.2)]),
  () => fuse([box(1.25, 0.02, 1.25), rz(0.5)], [tube(0.03, 0.03, 0.9), rx(PI / 2)], [ball(0.14), to(0, 0, 0.5)]),
  () => fuse([tube(0.035, 0.035, 1.7)], ...each(4, (i) => [ball(0.15 - i * 0.018), to(0, -0.72 + i * 0.48, 0)])),
  () => fuse(...[[0.6, 0, 0], [-0.3, 0, 0.52], [-0.3, 0, -0.52], [0, 0.85, 0]].map(([x, y, z]): Part => [ball(0.13), to(x!, y!, z!)]), ...each(3, (_, a) => [tube(0.03, 0.03, 1.02), rz(0.62), to(0.3, 0.42, 0), ry(a)]), [hoop(0.6, 0.03, 3), rx(PI / 2)]),
  () => fuse([tube(0.1, 0.1, 0.6)], ...each(3, (_, a) => [dish(0.3), rz(-PI / 2.6), to(0.42, 0.1, 0), ry(a)])),
  () => fuse(...each(6, (_, a) => [tube(0.27, 0.27, 0.05, 6), rz(-0.24), to(0.48, 0.06, 0), ry(a)]), [tube(0.27, 0.27, 0.05, 6)], [tube(0.02, 0.02, 0.7), to(0, 0.35, 0)], [box(0.16, 0.1, 0.16), to(0, 0.72, 0)]),
  () => fuse(...each(3, (i) => [box(0.42, 0.3, 0.42), to(0, -0.36 + i * 0.36, 0), ry(i * 0.5)]), [box(1.3, 0.03, 0.26), to(0, 0.36, 0)]),
  () => fuse([tube(0.2, 0.28, 0.5, 6)], [tube(0.07, 0.07, 1.1), rx(PI / 2), to(0, 0.1, 0.5)], [box(0.9, 0.04, 0.5), to(0, -0.2, -0.2)]),
  () => fuse([box(0.2, 0.2, 0.7)], [box(0.8, 0.03, 0.55), rz(0.5), to(0.42, 0.2, 0)], [box(0.8, 0.03, 0.55), rz(-0.5), to(-0.42, 0.2, 0)]),
  () => fuse([ball(0.32, 1)], [hoop(0.62, 0.04, 24), rx(1.2)], [hoop(0.5, 0.03, 24), rz(0.8)]),
  () => fuse([tube(0.05, 0.12, 1.5, 5)], ...each(5, (i) => [box(0.62 - i * 0.09, 0.03, 0.12), to(0, -0.5 + i * 0.26, 0), ry(i * 0.7)])),
  () => fuse([tube(0.45, 0.45, 0.1, 8)], [tube(0.2, 0.36, 0.26, 8), to(0, 0.17, 0)], [tube(0.02, 0.02, 0.6), to(0, 0.5, 0)], ...each(8, (_, a) => [box(0.34, 0.02, 0.1), to(0.6, 0, 0), ry(a)])),
]);

/** Places where people live and ships dock. About two units across. */
export const stations = lazy([
  () => fuse([hoop(0.78, 0.13, 24), rx(PI / 2)], [tube(0.2, 0.2, 1.2)], [box(1.5, 0.1, 0.12)], [box(0.12, 0.1, 1.5)]),
  () => fuse([hoop(0.7, 0.11, 24), rx(PI / 2), to(0, 0.38, 0)], [hoop(0.7, 0.11, 24), rx(PI / 2), to(0, -0.38, 0)], [tube(0.16, 0.16, 1.5)], ...each(3, (_, a) => [box(0.62, 0.07, 0.07), to(0.36, 0.38, 0), ry(a)]), ...each(3, (_, a) => [box(0.62, 0.07, 0.07), to(0.36, -0.38, 0), ry(a + 0.5)])),
  () => fuse([tube(0.42, 0.42, 1.6, 12)], [cone(0.42, 0.34, 12), to(0, 0.97, 0)], [tube(0.62, 0.62, 0.1, 12), to(0, -0.8, 0)], ...each(3, (_, a) => [box(0.05, 1.3, 0.42), to(0.72, 0, 0), ry(a)])),
  () => fuse([box(0.5, 0.5, 0.5)], ...each(4, (_, a) => [box(0.9, 0.18, 0.18), to(0.65, 0, 0), ry(a)]), ...each(4, (_, a) => [box(0.12, 0.5, 0.4), to(1.05, 0, 0), ry(a)])),
  () => fuse([tube(0.8, 0.62, 0.16, 14)], [tube(0.6, 0.5, 0.14, 14), to(0, 0.34, 0)], [tube(0.38, 0.32, 0.12, 14), to(0, 0.62, 0)], [tube(0.12, 0.12, 1.7), to(0, 0.1, 0)], [cone(0.12, 0.5), to(0, 1.2, 0)]),
  () => fuse([ball(0.5, 0)], ...each(5, (_, a) => [tube(0.05, 0.05, 0.7), rz(PI / 2), to(0.75, 0, 0), ry(a)]), ...each(5, (_, a) => [ball(0.19, 0), to(1.1, 0, 0), ry(a)])),
  () => fuse([hoop(0.85, 0.14, 18, PI * 1.45), rx(PI / 2)], [box(0.9, 0.16, 0.22)], [cone(0.13, 0.5, 5), rz(-PI / 2), to(0.6, 0, 0)]),
  () => fuse([box(1.9, 0.14, 0.2)], ...each(6, (i) => [box(0.09, 0.1, 0.7), to(-0.8 + i * 0.32, 0, i % 2 ? 0.4 : -0.4)]), [tube(0.24, 0.24, 0.5, 8)]),
  () => fuse(...each(6, (i, a) => [ball(0.24 - (i % 2) * 0.06, 1), to(0.72, 0, 0), ry(a)]), [hoop(0.72, 0.05, 24), rx(PI / 2)], [tube(0.05, 0.05, 1.2)], [ball(0.16), to(0, 0.6, 0)]),
  () => fuse([new T.OctahedronGeometry(0.62)], [hoop(0.95, 0.06, 4), rx(PI / 2)], [hoop(0.95, 0.06, 4), rx(PI / 2), rz(PI / 2)]),
  () => fuse(...each(3, (i) => [tube(0.2, 0.2, 1.5, 8), rx(PI / 2), to(-0.5 + i * 0.5, 0, 0)]), [box(1.5, 0.4, 0.18)], [box(1.9, 0.03, 0.5), to(0, 0.32, -0.4)]),
  () => fuse(...each(7, (i) => [box(0.9, 0.1, 0.32), to(0, -0.6 + i * 0.2, 0), ry(i * 0.45)]), [tube(0.08, 0.08, 1.7)]),
]);

/** Hulls, nose towards +z. */
export const ships = lazy([
  () => fuse([cone(0.32, 1.3, 4), rx(PI / 2)], [box(1.05, 0.08, 0.42), to(0, 0, -0.35)]),
  () => fuse([box(0.3, 0.26, 1.3)], [box(0.62, 0.36, 0.3), to(0, 0, -0.4)], [box(0.62, 0.36, 0.3), to(0, 0, 0)], [cone(0.17, 0.4, 4), rx(PI / 2), to(0, 0, 0.8)]),
  () => fuse([ball(0.34, 1), to(0, 0, 0.45)], [tube(0.09, 0.09, 1.0), rx(PI / 2)], [tube(0.3, 0.2, 0.34, 8), rx(PI / 2), to(0, 0, -0.55)]),
  () => fuse([tube(0.52, 0.4, 0.14, 12)], [ball(0.22, 1), to(0, 0.12, 0)], [box(0.12, 0.1, 0.7), to(0.3, 0, -0.4)], [box(0.12, 0.1, 0.7), to(-0.3, 0, -0.4)]),
  () => fuse([tube(0.05, 0.05, 1.5), rx(PI / 2)], ...each(4, (_, a) => [box(0.05, 0.42, 0.5), to(0, 0.3, -0.35), rz(a)]), [ball(0.15), to(0, 0, 0.75)]),
  () => fuse([hoop(0.42, 0.09, 16)], [cone(0.16, 1.2, 5), rx(PI / 2)]),
  () => fuse([cone(0.2, 1.5, 3), rx(PI / 2), to(0.24, 0, 0)], [cone(0.2, 1.5, 3), rx(PI / 2), to(-0.24, 0, 0)], [box(0.5, 0.1, 0.26), to(0, 0, -0.3)]),
  () => fuse([new T.OctahedronGeometry(0.4), (g) => g.scale(0.6, 0.5, 2)], [box(0.9, 0.04, 0.3), to(0, 0, -0.25)]),
  () => fuse([box(0.24, 0.5, 1.2)], [box(0.7, 0.08, 0.5), to(0, 0.24, -0.3)], [cone(0.2, 0.36, 4), rx(PI / 2), to(0, 0, 0.75)]),
]);

const own = (key: number, n: number, of: number, salt: number): number[] => {
  // A short, repeatable walk through the catalogue, without repeating a model.
  const step = [1, 3, 5, 7, 11].filter((s) => of % s || s === 1)[(key >>> salt) % 3]!;
  const from = (key >>> (salt + 3)) % of;
  return Array.from({ length: n }, (_, i) => (from + i * step) % of);
};
/** What a people builds, wherever it goes. */
export const yardOf = (key: number): { satellites: number[]; stations: number[]; freighter: number; warship: number } => ({
  satellites: own(key, 5, satellites.count, 2),
  stations: own(key, 4, stations.count, 9),
  freighter: (key >>> 17) % ships.count,
  warship: ((key >>> 17) + 1 + ((key >>> 5) % (ships.count - 1))) % ships.count,
});
