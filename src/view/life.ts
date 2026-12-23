import * as THREE from 'three';
import { emblemOf, paintEmblem } from '../lore/emblem';
import type { Galaxy, Star } from '../sim/galaxy';
import { peopleOf, styleOf } from '../lore/people';
import { levelOf, planetsOf, skinOf, spread, type Planet } from '../lore/planets';
import { hash } from '../sim/rng';
import type { State } from '../sim/types';
import { CORNERS, type Cells } from './cells';
import { skyline } from './cities';
import { ships, yardOf } from './craft';
import { INKDARK, inkOf, mixHex, PAPER, rgb, STAR_TINT } from './palette';

/** Stars that can show a town of one kind at the same time. */
const MOST_TOWNS = 270;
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

interface Orbit {
  planet: Planet;
  r: number;
  far: number;
  phase: number;
  speed: number;
}
interface Town {
  star: number;
  mesh: THREE.InstancedMesh;
  /** On the ground when -1, otherwise on top of this planet. */
  planet: number;
  size: number;
  color: string;
}

const ORRERY_VERT = /* glsl */ `
in vec3 aStar; in vec4 aOrbit; in vec3 aA, aB; in vec2 aKind; // orbit: distance, phase, speed, radius
uniform float uTime, uShow;
out vec3 vN, vSun, vA, vB; out vec2 vKind;
void main() {
  float a = aOrbit.y + uTime * aOrbit.z;
  vec3 at = vec3(cos(a) * aOrbit.x, 1.0, sin(a) * aOrbit.x);
  vN = normal; vSun = aOrbit.x > 0. ? normalize(vec3(-at.x, .35 * aOrbit.x, -at.z)) : vec3(0., 9., 0.); vA = aA; vB = aB; vKind = aKind;
  gl_Position = projectionMatrix * viewMatrix * vec4(aStar + at + position * aOrbit.w * uShow, 1.);
}`;
const ORRERY_FRAG = /* glsl */ `
in vec3 vN, vSun, vA, vB; in vec2 vKind;
uniform vec3 uDark;
out vec4 o;
void main() {
  vec3 n = normalize(vN);
  float s = vKind.y * 40.;
  float spots = sin(n.x * 4. + s) + sin(n.y * 5. + s * 1.7) + sin(n.z * 4.6 - s * .6) + .6 * sin(n.x * 9. - n.z * 7. + s);
  float bands = sin(n.y * 11. + s) + .5 * sin(n.y * 23. + s * 2.);
  vec3 c = mix(vA, vB, step(.25, vKind.x > .5 ? bands : spots));
  float l = dot(n, vSun) + step(4., length(vSun)) * 9.;
  c = mix(mix(c, uDark, .58), c, step(-.12, l));
  o = vec4(mix(c, vec3(1.), .16 * step(.62, l) * step(l, 2.)), 1.);
}`;
const LIFT = 1;
/** Numbers per body: star 3, orbit 4, two colours, kind 2. */
const WIDTH = 15;

/**
 * What you notice when you come closer: towns that grow with the wealth of a world, freighters on the lanes
 * between trading partners, fleets facing each other along a front, and a flag over every capital.
 * Everything here is read from the state of the galaxy and says nothing the simulation does not know.
 */
export class Life {
  readonly group = new THREE.Group();
  private readonly kinds: (THREE.InstancedMesh | undefined)[] = [];
  private towns: Town[] = [];
  private readonly orbits: Orbit[][] = [];
  private readonly orrery = new THREE.Group();
  private readonly u = { uTime: { value: 0 }, uShow: { value: 0 }, uDark: { value: new THREE.Vector3(...rgb(INKDARK)) } };
  private paths3!: THREE.LineSegments;
  /** Everything that circles a star, star after star, and the smaller buffers that hold only those in sight. */
  private bodies!: { all: Float32Array; from: number[]; ring: boolean[]; belt: boolean[] };
  private readonly shown: { mesh: THREE.Mesh; buf: THREE.InstancedInterleavedBuffer; want: (i: number) => boolean }[] = [];
  private seen = { x: 1e9, z: 0, reach: 0 };
  private readonly traders: THREE.InstancedMesh;
  private readonly fleets: THREE.InstancedMesh;
  private readonly flags = new Map<number, { g: THREE.Group; cloth: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; key: string }>();
  private readonly cloths = new Map<string, THREE.CanvasTexture>();
  private readonly pole = new THREE.CylinderGeometry(0.09, 0.09, 6.4, 6);
  private readonly wood = new THREE.MeshLambertMaterial({ color: INKDARK });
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
    this.traders = new THREE.InstancedMesh(ships.get(0), new THREE.MeshLambertMaterial({ color: PAPER, side: THREE.DoubleSide, flatShading: true }), TRADERS);
    this.fleets = new THREE.InstancedMesh(ships.get(0), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true }), WARSHIPS);
    for (const x of [this.traders, this.fleets]) {
      x.frustumCulled = false;
      x.count = 0;
    }
    this.group.add(this.traders, this.fleets, this.orrery);

    this.makeOrreries(cells, seed);
  }

  /** The worlds of every star, small enough to circle it on its own tile. */
  private makeOrreries(cells: Cells, seed: number): void {
    const all: number[] = [];
    const from: number[] = [];
    const ring: boolean[] = [];
    const belt: boolean[] = [];
    const put = (st: Star, orbit: number[], a: string, b: string, kind: number, tint: number, ringed: boolean, rock: boolean) => {
      all.push(st.x, 0, st.z, ...orbit, ...rgb(a), ...rgb(b), kind, tint);
      ring.push(ringed);
      belt.push(rock);
    };
    const lines: number[] = [];
    this.g.stars.forEach((st, i) => {
      let room = Infinity;
      for (let k = 0; k < cells.count[i]!; k++) room = Math.min(room, cells.data[(i * CORNERS + k) * 4 + 3]!);
      const far = Math.max(2.2, Math.min(4.8, room * 0.9));
      const ps = planetsOf(seed, i, st);
      const step = (far - 1.05) / ps.length;
      // The star itself: a ball that goes nowhere.
      from.push(ring.length);
      put(st, [0, 0, 0, 0.92 - st.cls * 0.05], STAR_TINT[st.cls]!, STAR_TINT[st.cls]!, 0, 0, false, false);
      this.orbits.push(ps.map((p, k) => {
        const u = (n: number) => hash(seed, i, k, n + 200) / 4294967296;
        const big = p.type === 'giant' || p.type === 'ringed';
        const d = 1.05 + step * (k + 0.55);
        const o: Orbit = { planet: p, r: p.type === 'belt' ? 0.09 : Math.min(big ? 0.92 : 0.6, Math.max(big ? 0.6 : 0.3, step * (big ? 0.95 : 0.45 + p.size * 0.5))), far: d, phase: u(1) * Math.PI * 2, speed: 0.55 / Math.sqrt(d * d * d) };
        const [a, b] = skinOf(p) as [string, string];
        const many = p.type === 'belt' ? 12 : 1;
        for (let m = 0; m < many; m++)
          put(st, [d + (many > 1 ? (u(20 + m) - 0.5) * 0.22 : 0), o.phase + (m / many) * Math.PI * 2 + (many > 1 ? u(40 + m) * 0.4 : 0), o.speed, o.r * (many > 1 ? 0.7 + u(60 + m) * 0.9 : 1)], a, b, big ? 1 : 0, p.tint, p.type === 'ringed', many > 1);
        if (p.type !== 'belt')
          for (let q = 0; q < 40; q++) for (const w of [q, q + 1]) lines.push(st.x + Math.cos((w / 40) * Math.PI * 2) * d, 0.12, st.z + Math.sin((w / 40) * Math.PI * 2) * d);
        return o;
      }));
    });
    const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: ORRERY_VERT, fragmentShader: ORRERY_FRAG, uniforms: this.u, side: THREE.DoubleSide });
    from.push(ring.length);
    this.bodies = { all: new Float32Array(all), from, ring, belt };
    const show = (base: THREE.BufferGeometry, want: (i: number) => boolean) => {
      const g = new THREE.InstancedBufferGeometry();
      g.index = base.index;
      g.setAttribute('position', base.getAttribute('position'));
      g.setAttribute('normal', base.getAttribute('normal'));
      const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(Math.max(1, ring.filter((_, k) => want(k)).length) * WIDTH), WIDTH);
      buf.setUsage(THREE.DynamicDrawUsage);
      let k = 0;
      for (const [name, n] of [['aStar', 3], ['aOrbit', 4], ['aA', 3], ['aB', 3], ['aKind', 2]] as const) {
        g.setAttribute(name, new THREE.InterleavedBufferAttribute(buf, n, k));
        k += n;
      }
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      this.shown.push({ mesh, buf, want });
      this.orrery.add(mesh);
    };
    show(new THREE.SphereGeometry(1, 14, 10), (k) => !belt[k]);
    show(new THREE.TetrahedronGeometry(1), (k) => belt[k]!);
    show(new THREE.RingGeometry(1.35, 2, 28).rotateX(-1.25), (k) => ring[k]!);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    this.paths3 = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: INKDARK, transparent: true, opacity: 0 }));
    this.paths3.frustumCulled = false;
    this.orrery.add(this.paths3);
    this.orrery.visible = false;
  }

  /** Hand only the systems in sight to the graphics card. */
  private gather(focus: THREE.Vector3, reach: number): void {
    const o = this.seen;
    const d = Math.hypot(focus.x - o.x, focus.z - o.z);
    // What was gathered reaches a little further than what is seen, so small moves need no new list.
    if (d + reach < o.reach && reach > o.reach * 0.55) return;
    this.seen = { x: focus.x, z: focus.z, reach: reach * 1.3 };
    const near = this.g.stars.map((s) => Math.hypot(s.x - focus.x, s.z - focus.z) < reach * 1.3);
    const { all, from } = this.bodies;
    for (const x of this.shown) {
      let n = 0;
      near.forEach((yes, i) => {
        if (yes) for (let k = from[i]!; k < from[i + 1]!; k++) if (x.want(k)) (x.buf.array as Float32Array).set(all.subarray(k * WIDTH, (k + 1) * WIDTH), n++ * WIDTH);
      });
      (x.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
      x.mesh.visible = n > 0;
      x.buf.needsUpdate = true;
    }
  }

  private town(style: number, size: 0 | 1 | 2): THREE.InstancedMesh {
    const i = style * 3 + size;
    let x = this.kinds[i];
    if (!x) {
      x = this.kinds[i] = new THREE.InstancedMesh(skyline(style, size), new THREE.MeshLambertMaterial({ flatShading: true, side: THREE.DoubleSide }), MOST_TOWNS);
      x.frustumCulled = false;
      this.group.add(x);
    }
    return x;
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
    const capital = new Set(s.live.map((c) => s.civs[c]!.capital));
    const looks = new Map<number, { style: number; ink: string }>();
    this.towns = [];
    for (let i = 0; i < this.g.stars.length; i++) {
      const o = s.owner[i]!;
      if (o < 0 || s.civs[o]!.origin === 'blight') continue;
      const c = s.civs[o]!;
      let look = looks.get(o);
      if (!look) looks.set(o, (look = { style: styleOf(s.civs, o), ink: inkOf(c) }));
      const wealth = Math.min(1.15, s.dev[i]! / 105) * (1 - s.ruin[i]! * 0.5);
      const size = capital.has(i) || wealth > 0.72 ? 2 : wealth > 0.3 ? 1 : 0;
      const color = mixHex(look.ink, PAPER, 0.74);
      // From this far a few houses are enough; only capitals show a whole skyline.
      this.towns.push({ star: i, mesh: this.town(look.style, capital.has(i) ? 2 : size ? 1 : 0), planet: -1, size: (0.5 + wealth * 0.36) * (capital.has(i) ? 1.2 : 1), color });
      // The same towns, seen from closer: on the worlds they really stand on.
      const orbits = this.orbits[i]!;
      const people = spread(orbits.map((x) => x.planet), s.pop[i]!, c.tech);
      orbits.forEach((x, k) => {
        if (x.planet.type === 'belt') return;
        const level = levelOf(x.planet, people[k]!, s.dev[i]!, c.tech);
        if (level) this.towns.push({ star: i, mesh: this.town(look.style, level >= 4 ? 2 : level >= 3 ? 1 : 0), planet: k, size: x.r * (0.34 + level * 0.06), color });
      });
    }
    // Freighters are built the way the largest trading nation builds them, warships by whoever sends them.
    const first = s.live.map((c) => s.civs[c]!).sort((a, b) => b.share - a.share)[0];
    if (first) {
      const yard = yardOf(peopleOf(s.civs, first.id).key);
      this.traders.geometry = ships.get(yard.freighter);
      this.fleets.geometry = ships.get(yard.warship);
    }
    this.placed = -1;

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
  frame(time: number, px: number, view: THREE.Quaternion, ghost: number, focus: THREE.Vector3): void {
    const near = 1 - THREE.MathUtils.smoothstep(px, 0.15, 0.32);
    const solid = 1 - ghost;
    // Closer still the town makes way for the system it belongs to.
    const inner = 1 - THREE.MathUtils.smoothstep(px, 0.085, 0.125);
    const show = inner * solid;
    this.orrery.visible = show > 0.03;
    this.u.uTime.value = time;
    this.u.uShow.value = show;
    (this.paths3.material as THREE.LineBasicMaterial).opacity = show * 0.42;
    if (this.orrery.visible) this.gather(focus, px * 900);
    this.raise(time, near * solid * (1 - inner), show, focus, px);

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

  /** Set up every town for this frame: on the ground, or riding on its world. */
  private raise(time: number, ground: number, sky: number, focus: THREE.Vector3, px: number): void {
    const key = sky > 0.03 ? -1 : Math.round(ground * 60);
    if (key >= 0 && key === this.placed) return;
    this.placed = key;
    for (const x of this.kinds) if (x) x.count = 0;
    const reach = (px * 900) ** 2;
    for (const t of this.towns) {
      const show = t.planet < 0 ? ground : sky;
      if (show < 0.03 || t.mesh.count >= MOST_TOWNS) continue;
      const st = this.g.stars[t.star]!;
      if (t.planet < 0) {
        // In front of the star, where its name does not cover it.
        const a = 3.6 + ((t.star * 0.73) % 1.6);
        this.p.set(st.x + Math.cos(a) * 1.9, 0, st.z + Math.sin(a) * 1.9);
        this.s.set(t.size, t.size * show * 1.15, t.size);
      } else {
        if ((st.x - focus.x) ** 2 + (st.z - focus.z) ** 2 > reach) continue;
        const o = this.orbits[t.star]![t.planet]!;
        const a = o.phase + time * o.speed;
        this.p.set(st.x + Math.cos(a) * o.far, LIFT + o.r * 0.86 * show, st.z + Math.sin(a) * o.far);
        this.s.setScalar(t.size * show);
      }
      this.q.setFromAxisAngle(up, (t.star * 0.73) % 6.28);
      t.mesh.setMatrixAt(t.mesh.count, this.m.compose(this.p, this.q, this.s));
      t.mesh.setColorAt(t.mesh.count++, this.col.set(t.color));
    }
    for (const x of this.kinds)
      if (x) {
        x.visible = x.count > 0;
        x.instanceMatrix.needsUpdate = true;
        if (x.instanceColor) x.instanceColor.needsUpdate = true;
      }
  }
  private placed = -1;

  /** Anything here that moves by itself at this distance? */
  moves(px: number): boolean {
    if (px < 0.125) return true;
    return px < 0.24 && (this.routes.length > 0 || this.fronts.length > 0);
  }

  dispose(): void {
    // Models are shared between galaxies and stay.
    for (const x of [...this.kinds, this.traders, this.fleets])
      if (x) {
        (x.material as THREE.Material).dispose();
        x.dispose();
      }
    for (const x of this.orrery.children as THREE.Mesh[]) {
      x.geometry.dispose();
      (x.material as THREE.Material).dispose();
    }
    for (const x of this.flags.values()) {
      x.cloth.geometry.dispose();
      x.cloth.material.dispose();
    }
    for (const t of this.cloths.values()) t.dispose();
    this.pole.dispose();
    this.wood.dispose();
  }
}
