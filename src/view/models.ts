import * as THREE from 'three';

type Move = (g: THREE.BufferGeometry) => unknown;
/** Glue simple solids into one, so that a whole model is drawn at once. */
export const fuse = (...parts: [THREE.BufferGeometry, ...Move[]][]): THREE.BufferGeometry => {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const [g, ...moves] of parts) {
    const p = g.index ? g.toNonIndexed() : g;
    for (const f of moves) f(p);
    p.computeVertexNormals();
    pos.push(...(p.getAttribute('position').array as Float32Array));
    nor.push(...(p.getAttribute('normal').array as Float32Array));
    p.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
};
const at = (x: number, y: number, z: number): Move => (g) => g.translate(x, y, z);
const turn = (x: number, y: number, z: number): Move => (g) => g.rotateX(x).rotateY(y).rotateZ(z);

let made: Record<string, THREE.BufferGeometry> | null = null;
/** Small paper models of the things people build in space. All about one unit across. */
export const models = (): Record<'dart' | 'satellite' | 'station' | 'fort' | 'archive' | 'panel' | 'rock' | 'monolith', THREE.BufferGeometry> => {
  made ??= {
    dart: fuse([new THREE.ConeGeometry(0.32, 1.3, 4), turn(Math.PI / 2, 0, 0)], [new THREE.BoxGeometry(1.05, 0.08, 0.42), at(0, 0, -0.35)]),
    satellite: fuse([new THREE.BoxGeometry(0.34, 0.34, 0.5)], [new THREE.BoxGeometry(1.5, 0.05, 0.36)]),
    station: fuse(
      [new THREE.TorusGeometry(0.72, 0.13, 6, 18), turn(Math.PI / 2, 0, 0)],
      [new THREE.CylinderGeometry(0.2, 0.2, 1.3, 8)],
      [new THREE.BoxGeometry(1.4, 0.1, 0.12)],
      [new THREE.BoxGeometry(0.12, 0.1, 1.4)],
    ),
    fort: fuse(
      [new THREE.CylinderGeometry(0.6, 0.75, 0.5, 5)],
      ...Array.from({ length: 5 }, (_, i): [THREE.BufferGeometry, ...Move[]] => [new THREE.ConeGeometry(0.26, 0.9, 4), at(0, 0.1, 0.8), (g) => g.rotateY((i / 5) * Math.PI * 2)]),
    ),
    archive: fuse([new THREE.BoxGeometry(1, 0.3, 1), at(0, -0.8, 0)], [new THREE.BoxGeometry(0.66, 0.55, 0.66), at(0, -0.4, 0)], [new THREE.BoxGeometry(0.32, 1.6, 0.32), at(0, 0.6, 0)]),
    panel: new THREE.CircleGeometry(0.5, 6),
    rock: new THREE.IcosahedronGeometry(0.5, 0),
    monolith: new THREE.BoxGeometry(0.28, 1.5, 0.12),
  };
  return made as ReturnType<typeof models>;
};
