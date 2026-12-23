import * as THREE from 'three';
import { emblemOf, paintEmblem } from '../lore/emblem';
import type { Galaxy } from '../sim/galaxy';
import { hash } from '../sim/rng';
import type { State } from '../sim/types';
import { CORNERS, type Cells } from './cells';
import { GROUND, INKDARK, inkOf, mixHex, PAPER } from './palette';

const MOST_HOUSES = 14;
const TRADERS = 90;
const WARSHIPS = 150;
const up = new THREE.Vector3(0, 1, 0);

interface Route {
  pts: { x: number; z: number }[];
  /** Distance travelled at each point. */
  at: number[];
  long: number;
  ships: number;
}

/**
 * What you notice when you come closer: towns that grow with the wealth of a world, freighters on the lanes
 * between trading partners, fleets facing each other along a front, and a flag over every capital.
 * Everything here is read from the state of the galaxy and says nothing the simulation does not know.
 */
export class Life {
  readonly group = new THREE.Group();
  private readonly houses: THREE.InstancedMesh;
  private readonly traders: THREE.InstancedMesh;
  private readonly fleets: THREE.InstancedMesh;
  private readonly flags = new Map<number, { g: THREE.Group; cloth: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; key: string }>();
  private readonly cloths = new Map<string, THREE.CanvasTexture>();
  private readonly pole = new THREE.CylinderGeometry(0.09, 0.09, 6.4, 6);
  private readonly wood = new THREE.MeshLambertMaterial({ color: INKDARK });
  private readonly sites: { x: number; z: number; w: number; d: number; h: number }[][] = [];
  private routes: Route[] = [];
  private fronts: { x: number; z: number; dx: number; dz: number; phase: number }[] = [];
  private readonly paths = new Map<string, number[]>();
  private gates = -1;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly col = new THREE.Color();

  constructor(
    private readonly g: Galaxy,
    cells: Cells,
    seed: number,
  ) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    this.houses = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), g.stars.length * MOST_HOUSES);
    this.houses.frustumCulled = false;
    this.houses.count = 0;

    // A folded paper dart, nose towards +z.
    const dart = new THREE.BufferGeometry();
    dart.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 1, -0.62, 0, -0.8, 0, 0.42, -0.5, 0, 0, 1, 0, 0.42, -0.5, 0.62, 0, -0.8, -0.62, 0, -0.8, 0.62, 0, -0.8, 0, 0.42, -0.5], 3));
    dart.computeVertexNormals();
    this.traders = new THREE.InstancedMesh(dart, new THREE.MeshLambertMaterial({ color: PAPER, side: THREE.DoubleSide, flatShading: true }), TRADERS);
    this.fleets = new THREE.InstancedMesh(dart, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true }), WARSHIPS);
    for (const x of [this.traders, this.fleets]) {
      x.frustumCulled = false;
      x.count = 0;
    }
    this.group.add(this.houses, this.traders, this.fleets);

    // Building plots, scattered around each star but never on top of it or over the edge.
    for (let i = 0; i < g.stars.length; i++) {
      let room = Infinity;
      for (let k = 0; k < cells.count[i]!; k++) room = Math.min(room, cells.data[(i * CORNERS + k) * 4 + 3]!);
      const far = Math.max(2, Math.min(4.6, room * 0.8));
      const list: (typeof this.sites)[number] = [];
      for (let k = 0; k < MOST_HOUSES; k++) {
        const u = (n: number) => hash(seed, i, k, n + 80) / 4294967296;
        const a = k * 2.399963 + u(1) * 0.9;
        // Towns are dense in the middle, so the first plots lie close to the star.
        const r = 1.35 + (Math.min(far, 3.3) - 1.35) * Math.sqrt((k + 0.2 + u(2) * 0.6) / MOST_HOUSES);
        list.push({ x: g.stars[i]!.x + Math.cos(a) * r, z: g.stars[i]!.z + Math.sin(a) * r, w: 0.5 + u(3) * 0.42, d: 0.5 + u(4) * 0.42, h: (0.5 + u(5) * 0.8) * (1.75 - (r / 3.3) * 1.1) });
      }
      this.sites.push(list);
    }
  }

  /** Lanes from one star to another, or null when nobody can get there. */
  private path(s: State, a: number, b: number): number[] | null {
    const key = `${a}>${b}`;
    const known = this.paths.get(key);
    if (known) return known.length ? known : null;
    const from = new Int16Array(this.g.stars.length).fill(-2);
    from[a] = -1;
    const q = [a];
    for (let k = 0; k < q.length && from[b] === -2; k++) {
      const i = q[k]!;
      const next = (j: number) => {
        if (from[j] !== -2) return;
        from[j] = i;
        q.push(j);
      };
      this.g.lanes[i]!.forEach(next);
      for (const [x, y] of s.gates) if (x === i) next(y);
        else if (y === i) next(x);
    }
    const out: number[] = [];
    if (from[b] !== -2) for (let i = b; i >= 0; i = from[i]!) out.push(i);
    out.reverse();
    this.paths.set(key, out);
    return out.length ? out : null;
  }

  /** Read the galaxy again. */
  update(s: State): void {
    if (this.gates !== s.gates.length) {
      this.gates = s.gates.length;
      this.paths.clear();
    }
    let n = 0;
    const capital = new Set(s.live.map((c) => s.civs[c]!.capital));
    const tint = new Map<number, [string, string]>();
    for (let i = 0; i < this.g.stars.length; i++) {
      const o = s.owner[i]!;
      if (o < 0 || s.civs[o]!.origin === 'blight') continue;
      let c = tint.get(o);
      if (!c) tint.set(o, (c = [mixHex(inkOf(s.civs[o]), GROUND, 0.42), mixHex(inkOf(s.civs[o]), PAPER, 0.72)]));
      const wealth = Math.min(1.15, s.dev[i]! / 105);
      const cap = capital.has(i);
      const count = Math.min(MOST_HOUSES, Math.round(wealth * 10 + (cap ? 3 : 0)));
      for (let k = 0; k < count; k++) {
        const h = this.sites[i]![k]!;
        this.p.set(h.x, 0, h.z);
        this.s.set(h.w, h.h * (0.45 + wealth * 0.95) * (cap ? 1.5 : 1) * (1 - s.ruin[i]! * 0.6), h.d);
        // Streets run in one direction per world.
        this.q.setFromAxisAngle(up, (i * 0.73) % 1.57);
        this.houses.setMatrixAt(n, this.m.compose(this.p, this.q, this.s));
        this.houses.setColorAt(n, this.col.set(c[k % 4 === 1 ? 1 : 0]!));
        n++;
      }
    }
    this.houses.count = n;
    this.houses.instanceMatrix.needsUpdate = true;
    if (this.houses.instanceColor) this.houses.instanceColor.needsUpdate = true;

    this.routes = [];
    const trade = [...s.rels.values()].filter((r) => r.trade > 4 && r.met >= 0 && s.live.includes(r.a) && s.live.includes(r.b)).sort((a, b) => b.trade - a.trade).slice(0, 22);
    for (const r of trade) {
      const way = this.path(s, s.civs[r.a]!.capital, s.civs[r.b]!.capital);
      if (!way || way.length < 2) continue;
      const pts = way.map((i) => ({ x: this.g.stars[i]!.x, z: this.g.stars[i]!.z }));
      const at = [0];
      for (let k = 1; k < pts.length; k++) at.push(at[k - 1]! + Math.hypot(pts[k]!.x - pts[k - 1]!.x, pts[k]!.z - pts[k - 1]!.z));
      this.routes.push({ pts, at, long: at[at.length - 1]!, ships: 1 + Math.floor(r.trade / 5) });
    }

    // Two ships for every stretch of border where soldiers of both sides stand.
    this.fronts = [];
    let f = 0;
    const holder = (i: number) => (s.occ[i]! >= 0 ? s.occ[i]! : s.owner[i]!);
    for (const w of s.wars)
      for (let i = 0; i < this.g.stars.length && f < WARSHIPS - 3; i++) {
        const a = holder(i);
        const side = w.sa.includes(a) ? w.sb : w.sb.includes(a) ? w.sa : null;
        if (!side) continue;
        for (const j of this.g.lanes[i]!) {
          if (!side.includes(holder(j)) || f >= WARSHIPS - 3) continue;
          const p = this.g.stars[i]!;
          const e = this.g.stars[j]!;
          const d = Math.hypot(e.x - p.x, e.z - p.z);
          const dx = (e.x - p.x) / d;
          const dz = (e.z - p.z) / d;
          this.col.set(mixHex(inkOf(s.civs[a]), INKDARK, 0.55));
          for (const k of [-1, 0, 1]) {
            this.fronts.push({ x: p.x + dx * (d * 0.5 - 2.1 - Math.abs(k) * 0.8) - dz * k * 1.25, z: p.z + dz * (d * 0.5 - 2.1 - Math.abs(k) * 0.8) + dx * k * 1.25, dx, dz, phase: (i * 7 + j * 3 + k) % 11 });
            this.fleets.setColorAt(f++, this.col);
          }
        }
      }
    this.fleets.count = f;
    if (this.fleets.instanceColor) this.fleets.instanceColor.needsUpdate = true;

    const seen = new Set<number>();
    for (const id of s.live) {
      const c = s.civs[id]!;
      const e = emblemOf(c);
      let x = this.flags.get(id);
      if (!x) {
        const g = new THREE.Group();
        const pole = new THREE.Mesh(this.pole, this.wood);
        pole.position.y = 3.2;
        const cloth = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 3.1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }));
        g.add(pole, cloth);
        this.group.add(g);
        this.flags.set(id, (x = { g, cloth, key: '' }));
      }
      if (x.key !== e.key) {
        x.key = e.key;
        let t = this.cloths.get(e.key);
        if (!t) {
          const el = document.createElement('canvas');
          el.width = el.height = 128;
          paintEmblem(el.getContext('2d')!, e, 64, 64, 128);
          t = new THREE.CanvasTexture(el);
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = 4;
          this.cloths.set(e.key, t);
        }
        x.cloth.material.map = t;
        x.cloth.material.needsUpdate = true;
      }
      x.g.position.set(this.g.stars[c.capital]!.x, 0, this.g.stars[c.capital]!.z);
      seen.add(id);
    }
    for (const [id, x] of this.flags)
      if (!seen.has(id)) {
        this.group.remove(x.g);
        x.cloth.geometry.dispose();
        x.cloth.material.dispose();
        this.flags.delete(id);
      }
  }

  /** `px` is how much of the map one pixel covers, `view` how the camera is turned, `ghost` how far the body has faded. */
  frame(time: number, px: number, view: THREE.Quaternion, ghost: number): void {
    const near = 1 - THREE.MathUtils.smoothstep(px, 0.15, 0.32);
    const solid = 1 - ghost;
    this.houses.visible = near * solid > 0.03;
    this.houses.scale.y = Math.max(0.001, near * solid);

    // Far away the ships would only be specks, so they grow a little instead of vanishing at once.
    const calm = 1 - THREE.MathUtils.smoothstep(px, 0.24, 0.38);
    this.traders.visible = calm * solid > 0.03;
    let n = 0;
    if (this.traders.visible) {
      const size = Math.max(0.85, px * 5) * calm * solid;
      for (const r of this.routes)
        for (let k = 0; k < r.ships && n < TRADERS; k++) {
          const back = k % 2 === 1;
          let d = ((time * 5.5 + (k / r.ships) * r.long * 2 + r.long * 0.37) % (r.long * 2)) / 2;
          if (back) d = r.long - d;
          let i = 1;
          while (i < r.at.length - 1 && r.at[i]! < d) i++;
          const a = r.pts[i - 1]!;
          const b = r.pts[i]!;
          const u = (d - r.at[i - 1]!) / (r.at[i]! - r.at[i - 1]! || 1);
          // Keep to one side of the lane, so ships that meet do not collide.
          const side = back ? -0.45 : 0.45;
          const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          this.p.set(a.x + (b.x - a.x) * u - ((b.z - a.z) / len) * side, 1.1, a.z + (b.z - a.z) * u + ((b.x - a.x) / len) * side);
          this.q.setFromAxisAngle(up, Math.atan2(b.x - a.x, b.z - a.z) + (back ? Math.PI : 0));
          this.traders.setMatrixAt(n++, this.m.compose(this.p, this.q, this.s.setScalar(size)));
        }
      this.traders.count = n;
      this.traders.instanceMatrix.needsUpdate = true;
    }

    this.fleets.visible = this.fronts.length > 0 && solid > 0.03;
    if (this.fleets.visible) {
      const size = Math.min(1.5, Math.max(0.95, px * 4)) * solid;
      this.fronts.forEach((f, i) => {
        const push = Math.sin(time * 1.7 + f.phase) * 0.45;
        this.p.set(f.x + f.dx * push, 0.7, f.z + f.dz * push);
        this.q.setFromAxisAngle(up, Math.atan2(f.dx, f.dz));
        this.fleets.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(size)));
      });
      this.fleets.instanceMatrix.needsUpdate = true;
    }

    // Flags always face the viewer, whether they look from above or from the side.
    const tall = Math.max(1, Math.min(2, px * 5.6)) * solid;
    for (const { g, cloth } of this.flags.values()) {
      g.visible = solid > 0.05;
      g.scale.setScalar(Math.max(0.01, tall));
      cloth.quaternion.copy(view);
      cloth.position.set(1.62, 0, 0).applyQuaternion(view);
      cloth.position.y += 5;
      cloth.rotateY(Math.sin(time * 1.3 + g.position.x) * 0.16);
    }
  }

  /** Anything here that moves by itself at this distance? */
  moves(px: number): boolean {
    return px < 0.24 && (this.routes.length > 0 || this.fronts.length > 0);
  }

  dispose(): void {
    for (const x of [this.houses, this.traders, this.fleets]) {
      (x.material as THREE.Material).dispose();
      x.dispose();
    }
    this.houses.geometry.dispose();
    this.traders.geometry.dispose();
    for (const x of this.flags.values()) {
      x.cloth.geometry.dispose();
      x.cloth.material.dispose();
    }
    for (const t of this.cloths.values()) t.dispose();
    this.pole.dispose();
    this.wood.dispose();
  }
}
