import * as THREE from 'three';
import type { Cosmos } from '../sim/cosmos';
import { hash } from '../sim/rng';
import type { Timeline } from '../sim/timeline';
import { TPY } from '../sim/types';
import { baseOf, berths, GALAXIES, type Berth } from '../sim/universe';
import { inkOf, mixHex, GROUND, SIGNAL, STAR_TINT } from './palette';

interface Item {
  group: THREE.Group;
  dust: THREE.InstancedMesh | null;
  tiles: THREE.InstancedMesh | null;
  halo: THREE.Mesh;
  key: string;
}
const LAYERS = 3;

/**
 * The view from outside: every galaxy as a small model of its own history, hanging in the dark. They are cut
 * from fewer pieces than the galaxy one stands in, but show the same thing: who rules now, and who ruled before.
 */
export class UniverseScene {
  readonly scene = new THREE.Scene();
  readonly berths: Berth[];
  private readonly items: Item[] = [];
  private readonly prism = new THREE.CylinderGeometry(1, 1, 1, 9);
  private readonly far: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor(readonly cosmos: Cosmos) {
    this.berths = berths(baseOf(cosmos.first.seed));
    this.prism.translate(0, -0.5, 0);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6a7ad8, 1.7));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(-400, 700, 500);
    this.scene.add(sun);
    for (const b of this.berths) {
      const group = new THREE.Group();
      group.position.set(b.x, b.y, b.z);
      group.rotation.set(b.tilt, b.turn, b.tilt * 0.6);
      group.scale.setScalar(b.size * 0.92);
      const halo = new THREE.Mesh(new THREE.RingGeometry(112, 114, 96), new THREE.MeshBasicMaterial({ color: '#7f92e6', transparent: true, opacity: 0.5, side: THREE.DoubleSide, toneMapped: false }));
      halo.rotation.x = -Math.PI / 2;
      group.add(halo);
      this.scene.add(group);
      this.items.push({ group, tiles: null, dust: null, halo, key: '' });
    }
    this.far = this.makeFar();
    this.scene.add(this.far);
  }

  /** Galaxies too distant to visit, printed as small spirals. */
  private makeFar(): THREE.InstancedMesh {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    x.translate(64, 64);
    x.fillStyle = '#fff';
    for (let arm = 0; arm < 3; arm++)
      for (let i = 0; i < 46; i++) {
        const r = 6 + i * 1.15;
        const a = arm * 2.094 + i * 0.075;
        x.beginPath();
        x.arc(Math.cos(a) * r, Math.sin(a) * r, 5.2 - i * 0.085, 0, 7);
        x.fill();
      }
    x.beginPath();
    x.arc(0, 0, 10, 0, 7);
    x.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    const n = 190;
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }), n);
    let s = 11;
    const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const d = 2600 + rnd() * 2600;
      const k = Math.sqrt(1 - u * u) * d;
      this.p.set(Math.cos(a) * k, u * d, Math.sin(a) * k);
      this.q.setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6));
      mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(60 + rnd() * rnd() * 240)));
      mesh.setColorAt(i, this.c.set(mixHex(GROUND, '#aebcf5', 0.3 + rnd() * 0.45)));
    }
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Small stars nobody has named, strewn along the same arms. */
  private makeDust(t: Timeline): THREE.InstancedMesh {
    const g = t.world.galaxy;
    const each = Math.round(1300 / g.stars.length);
    const x = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }), g.stars.length * each);
    let n = 0;
    g.stars.forEach((s, i) => {
      for (let k = 0; k < each; k++) {
        const u = (m: number) => hash(t.world.seed, i, k, m + 400) / 4294967296;
        const d = g.spacing * (0.5 + (u(1) + u(2)) * 0.95);
        const a = u(3) * Math.PI * 2;
        const r = 0.35 + u(4) ** 3 * 1.15;
        x.setMatrixAt(n, this.m.compose(this.p.set(s.x + Math.cos(a) * d, (u(5) - 0.5) * 7 - 2, s.z + Math.sin(a) * d), this.q.identity(), this.s.set(r, 1, r)));
        x.setColorAt(n++, this.c.set(mixHex(STAR_TINT[Math.floor(u(6) * 7)]!, GROUND, 0.2 + u(7) * 0.5)));
      }
    });
    x.frustumCulled = false;
    return x;
  }

  /** Repaint the galaxies whose histories have reached this moment. */
  update(tick: number, here: number): void {
    this.items.forEach((it, k) => {
      (it.halo.material as THREE.MeshBasicMaterial).color.set(k === here ? SIGNAL : '#7f92e6');
      const t = this.cosmos.lines[k];
      if (!t) return;
      const known = t.head >= tick;
      const key = `${t.id}|${known ? tick : `-${Math.floor(t.head / 80)}`}`;
      if (key === it.key) return;
      it.key = key;
      const at = known ? tick : t.head;
      const st = t.world.galaxy.stars;
      if (!it.tiles) {
        it.tiles = new THREE.InstancedMesh(this.prism, new THREE.MeshLambertMaterial({ flatShading: true }), st.length * LAYERS);
        it.tiles.frustumCulled = false;
        it.group.add(it.tiles);
        it.dust = this.makeDust(t);
        it.group.add(it.dust);
      }
      // Thin enough that arms, bars and rings can still be told apart.
      const wide = t.world.galaxy.spacing * 0.5;
      const tall = 46 * (1 - 1 / (1 + tick / TPY / 420));
      const scale = tall / Math.max(1, tick);
      // The last few owners of every star, newest first.
      const runs = t.owners;
      const past: number[][] = st.map(() => []);
      for (let i = 0; i < runs.star.length; i++) if (runs.from[i]! <= at) past[runs.star[i]!]!.push(i);
      let n = 0;
      const put = (x: number, y: number, z: number, r: number, h: number, color: string) => {
        it.tiles!.setMatrixAt(n, this.m.compose(this.p.set(x, y, z), this.q.identity(), this.s.set(r, h, r)));
        it.tiles!.setColorAt(n++, this.c.set(color));
      };
      st.forEach((s, i) => {
        const list = past[i]!;
        const now = list[list.length - 1];
        if (now === undefined || (runs.to[now]! >= 0 && runs.to[now]! <= at)) {
          put(s.x, 0, s.z, 1.7, 0.6, mixHex(STAR_TINT[s.cls]!, GROUND, 0.25));
          return;
        }
        for (let j = 0; j < LAYERS && j < list.length; j++) {
          const r = list[list.length - 1 - j]!;
          const last = j === LAYERS - 1 || j === list.length - 1;
          const from = last ? runs.from[list[0]!]! : runs.from[r]!;
          const to = j ? runs.from[list[list.length - j]!]! : at;
          put(s.x, (to - at) * scale, s.z, wide * (1 - j * 0.004), Math.max(0.8, (to - from) * scale), inkOf(t.now.civs[runs.who[r]!]));
        }
      });
      it.tiles.count = n;
      it.tiles.instanceMatrix.needsUpdate = true;
      if (it.tiles.instanceColor) it.tiles.instanceColor.needsUpdate = true;
    });
  }

  frame(time: number): void {
    // A slow drift, each at its own pace.
    this.items.forEach((it, k) => (it.group.rotation.y = this.berths[k]!.turn + time * 0.012 * (k % 2 ? 1 : -1) * (k ? 1 : 0.6)));
  }

  pick(ray: THREE.Ray): number {
    let best = -1;
    let d = Infinity;
    for (let k = 0; k < GALAXIES; k++) {
      const b = this.berths[k]!;
      const hit = ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(b.x, b.y - 18, b.z), 104 * b.size), this.p);
      if (hit && hit.distanceTo(ray.origin) < d) {
        d = hit.distanceTo(ray.origin);
        best = k;
      }
    }
    return best;
  }

  dispose(): void {
    for (const it of this.items) {
      it.tiles?.dispose();
      (it.tiles?.material as THREE.Material | undefined)?.dispose();
      it.dust?.geometry.dispose();
      (it.dust?.material as THREE.Material | undefined)?.dispose();
      it.dust?.dispose();
      it.halo.geometry.dispose();
      (it.halo.material as THREE.Material).dispose();
    }
    this.far.geometry.dispose();
    this.prism.dispose();
  }
}
