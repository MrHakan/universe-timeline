import * as THREE from 'three';
import { peopleOf, styleOf } from '../lore/people';
import { levelOf, planetsOf, skinOf, spread, type Level, type Planet, type PlanetType } from '../lore/planets';
import type { Star } from '../sim/galaxy';
import { hash } from '../sim/rng';
import type { State, World } from '../sim/types';
import { buildings, isBuilding, landAt, raft } from './cities';
import { satellites, ships, stations, yardOf } from './craft';
import { models } from './models';
import { DEEP, GROUND, INKDARK, inkOf, mixHex, PAPER, rgb, SIGNAL, STAR_TINT, WAR } from './palette';
import { PLANET_FRAG, PLANET_VERT, SUN_FRAG } from './planet-shader';

const KIND: Record<Exclude<PlanetType, 'belt'>, number> = { lava: 0, rock: 1, desert: 2, ocean: 3, garden: 4, ice: 5, giant: 6, ringed: 7 };
const SUN_SIZE = [11, 9.2, 7.8, 7, 6.2, 5.3, 4.2];
const v3 = (h: string) => new THREE.Vector3(...rgb(h));
const flat = (hex: string, o: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color: hex, flatShading: true, ...o });

export interface Body {
  planet: Planet;
  /** Drawn radius, distance from the star, where it started and how fast it goes round. */
  r: number;
  orbit: number;
  phase: number;
  speed: number;
  group: THREE.Group;
  ball: THREE.Mesh | null;
  mat: THREE.ShaderMaterial | null;
  /** Turns with the ground: cities stand on it. */
  ground: THREE.Group;
  build: THREE.Group;
  seed: number;
  people: number;
  level: Level;
}

export interface Tag {
  at: THREE.Vector3;
  /** Radius of the thing it names, in scene units. */
  r: number;
  planet: number;
  work: string | null;
}

const surface = (uniforms: Record<string, unknown>, frag = PLANET_FRAG): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: PLANET_VERT, fragmentShader: frag, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])) });

const BALL = new THREE.SphereGeometry(1, 64, 40);
const SMALL = new THREE.SphereGeometry(1, 24, 16);

/**
 * One star with everything that goes round it. The worlds themselves never change; what people have made of
 * them is read from the galaxy at whatever moment is being looked at.
 */
export class SystemScene {
  readonly scene = new THREE.Scene();
  bodies: Body[] = [];
  index = -1;
  /** Radius of the outermost thing worth seeing. */
  extent = 100;
  main = 0;
  tags: Tag[] = [];
  private world: World | null = null;
  private readonly root = new THREE.Group();
  private readonly works = new THREE.Group();
  private sun: THREE.Mesh | null = null;
  private corona: THREE.Group | null = null;
  private beltMines: THREE.InstancedMesh | null = null;
  private readonly traffic: THREE.InstancedMesh;
  private readonly siege: THREE.InstancedMesh;
  private readonly lamp = new THREE.PointLight(0xffffff, 3, 0, 0);
  private readonly mark: THREE.Mesh;
  private key = '';
  private lines: { a: number; b: number; k: number }[] = [];
  private time = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly look = new THREE.Vector3();

  constructor(sky: THREE.Object3D) {
    this.scene.add(this.root, this.works, this.lamp, new THREE.HemisphereLight(0xffffff, 0x5a6bd0, 0.95), sky);
    this.traffic = new THREE.InstancedMesh(models().dart, flat(PAPER, { emissive: new THREE.Color(PAPER), emissiveIntensity: 0.35 }), 60);
    this.siege = new THREE.InstancedMesh(models().dart, flat('#ffffff', { emissive: new THREE.Color(WAR), emissiveIntensity: 0.25 }), 36);
    for (const x of [this.traffic, this.siege]) {
      x.frustumCulled = false;
      x.count = 0;
      this.scene.add(x);
    }
    this.mark = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.05, 72), new THREE.MeshBasicMaterial({ color: SIGNAL, side: THREE.DoubleSide, toneMapped: false }));
    this.mark.visible = false;
    this.scene.add(this.mark);
  }

  // ---------------------------------------------------------------- what nature made

  load(world: World, index: number): void {
    if (this.world === world && this.index === index) return;
    this.world = world;
    this.index = index;
    this.key = '';
    this.clear(this.root);
    this.clear(this.works);
    this.bodies = [];
    this.beltMines = null;
    const star = world.galaxy.stars[index]!;
    const ps = planetsOf(world.seed, index, star);
    const sunR = SUN_SIZE[star.cls]!;
    this.makeSun(star, sunR);

    let d = sunR * 1.62 + 4;
    ps.forEach((p, k) => {
      const u = (n: number) => hash(world.seed, index, k, n + 200) / 4294967296;
      const big = p.type === 'giant' || p.type === 'ringed';
      const r = p.type === 'belt' ? 2.4 : big ? 6.2 + (p.size - 0.72) * 10.5 : 1.5 + p.size * 5.4;
      const wide = p.type === 'ringed' ? r * 1.9 : p.type === 'belt' ? 3 : r * (big ? 1.25 : 1.15);
      d += wide + 0.8;
      const b: Body = { planet: p, r, orbit: d, phase: u(1) * Math.PI * 2, speed: 4.6 / Math.sqrt(d * d * d), group: new THREE.Group(), ball: null, mat: null, ground: new THREE.Group(), build: new THREE.Group(), seed: 0, people: 0, level: 0 };
      d += wide + 0.8;
      this.bodies.push(b);
      if (p.main) this.main = k;
      this.addOrbit(b);
      if (p.type === 'belt') this.makeBelt(b, u);
      else this.makePlanet(b, k, u);
      if (p.type === 'belt') b.group.add(b.build);
      this.root.add(b.group);
    });
    this.extent = d + 4;
    this.addRim(this.extent);
  }

  private clear(g: THREE.Object3D): void {
    g.traverse((x) => {
      if (x instanceof THREE.Mesh || x instanceof THREE.Line || x instanceof THREE.LineSegments) {
        const geo = x.geometry as THREE.BufferGeometry;
        if (geo !== BALL && geo !== SMALL && geo !== raft() && !Object.values(models()).includes(geo) && !satellites.has(geo) && !stations.has(geo) && !isBuilding(geo)) geo.dispose();
        if (x instanceof THREE.InstancedMesh) x.dispose();
        for (const m of [x.material].flat() as THREE.Material[]) m.dispose();
      }
    });
    g.clear();
  }

  private makeSun(star: Star, r: number): void {
    const tint = STAR_TINT[star.cls]!;
    this.sun = new THREE.Mesh(BALL, surface({ uA: v3(tint), uTime: 0 }, SUN_FRAG));
    this.sun.scale.setScalar(r);
    this.corona = new THREE.Group();
    // Printed light: a burst of flat rays and three pale rings.
    const pts: number[] = [];
    const n = 28;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const w = 0.045;
      const long = r * (i % 2 ? 1.62 : 1.95);
      pts.push(Math.sin(a - w) * r * 1.2, Math.cos(a - w) * r * 1.2, 0, Math.sin(a) * long, Math.cos(a) * long, 0, Math.sin(a + w) * r * 1.2, Math.cos(a + w) * r * 1.2, 0);
    }
    const rays = new THREE.BufferGeometry();
    rays.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.corona.add(new THREE.Mesh(rays, new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })));
    for (const [a, b, o] of [[1.0, 1.2, 0.42], [1.2, 1.48, 0.2]] as const)
      this.corona.add(new THREE.Mesh(new THREE.RingGeometry(r * a, r * b, 64), new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })));
    this.root.add(this.sun, this.corona);
    this.lamp.color.set(mixHex(tint, '#ffffff', 0.55));
  }

  private addOrbit(b: Body): void {
    const pts: number[] = [];
    for (let i = 0; i <= 160; i++) {
      const a = (i / 160) * Math.PI * 2;
      pts.push(Math.cos(a) * b.orbit, 0, Math.sin(a) * b.orbit);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.root.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#8fa0ea', transparent: true, opacity: b.planet.type === 'belt' ? 0.14 : b.planet.main ? 0.7 : 0.38 })));
  }

  private addRim(r: number): void {
    const pts: number[] = [];
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * Math.PI * 2;
      const b = ((i + 1) / 180) * Math.PI * 2;
      pts.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(b) * r, 0, Math.sin(b) * r);
      const k = i % 15 === 0 ? 0.95 : i % 5 === 0 ? 0.975 : 0.988;
      pts.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(a) * r * k, 0, Math.sin(a) * r * k);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.root.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#7f92e6', transparent: true, opacity: 0.4 })));
  }

  private skin(p: Planet, seed: number): THREE.ShaderMaterial {
    const [a, b, c, d] = skinOf(p) as [string, string, string, string];
    return surface({
      uCenter: new THREE.Vector3(), uA: v3(a), uB: v3(b), uC: v3(c), uD: v3(d), uInk: v3(PAPER), uDark: v3(INKDARK), uGround: v3(GROUND), uLamp: v3('#ffe39a'), uWar: v3(WAR),
      uType: KIND[p.type as Exclude<PlanetType, 'belt'>] ?? 1, uSeed: seed, uCity: 0, uRuin: 0, uBlight: 0, uTime: 0, uFine: 0,
    });
  }

  private makePlanet(b: Body, k: number, u: (n: number) => number): void {
    const p = b.planet;
    b.seed = u(2);
    b.mat = this.skin(p, b.seed);
    b.ball = new THREE.Mesh(BALL, b.mat);
    b.ball.scale.setScalar(b.r);
    const tilt = (u(3) - 0.5) * (p.type === 'ringed' ? 0.9 : 0.7);
    // Everything that belongs to the world leans with its axis.
    const axis = new THREE.Group();
    axis.rotation.z = tilt;
    axis.add(b.ball, b.ground, b.build);
    b.group.add(axis);
    if (p.type === 'ringed') {
      const [a, , c, e] = skinOf(p) as [string, string, string, string];
      const rings = new THREE.Group();
      let r = 1.28;
      for (let i = 0; i < 6; i++) {
        const w = 0.05 + u(10 + i) * 0.16;
        rings.add(new THREE.Mesh(new THREE.RingGeometry(b.r * r, b.r * (r + w), 90), new THREE.MeshBasicMaterial({ color: [a, c, e][i % 3]!, transparent: true, opacity: 0.55 + u(20 + i) * 0.4, side: THREE.DoubleSide, toneMapped: false })));
        r += w + 0.02 + u(30 + i) * 0.05;
      }
      rings.rotation.set(Math.PI / 2, 0, 0);
      axis.add(rings);
    }
    const big = p.type === 'giant' || p.type === 'ringed';
    const n = Math.min(p.moons, big ? 5 : 2);
    for (let i = 0; i < n; i++) {
      const moon: Planet = { type: u(40 + i) < 0.55 ? 'rock' : 'ice', size: 0.3, moons: 0, main: false, turn: 0, tint: u(50 + i) };
      const mat = this.skin(moon, u(60 + i));
      const x = new THREE.Mesh(SMALL, mat);
      const mr = b.r * (big ? 0.07 + u(70 + i) * 0.09 : 0.18 + u(70 + i) * 0.12);
      x.scale.setScalar(mr);
      x.userData = { moon: true, far: b.r * (p.type === 'ringed' ? 2.3 : 1.75) + i * b.r * (big ? 0.42 : 0.55), phase: u(80 + i) * 6.28, speed: 0.5 / (1 + i * 0.6), lean: (u(90 + i) - 0.5) * 0.5, mat };
      b.group.add(x);
    }
    b.group.userData.k = k;
  }

  private makeBelt(b: Body, u: (n: number) => number): void {
    const n = 420;
    const x = new THREE.InstancedMesh(models().rock, flat('#ffffff'), n);
    const c = new THREE.Color();
    const s = skinOf(b.planet);
    for (let i = 0; i < n; i++) {
      const v = (k: number) => hash(this.world!.seed, this.index, i, k + 300) / 4294967296;
      const a = (i / n) * Math.PI * 2 + v(1) * 0.05;
      const d = b.orbit + (v(2) + v(3) - 1) * 3.4;
      this.p.set(Math.cos(a) * d, (v(4) - 0.5) * 1.8, Math.sin(a) * d);
      this.q.setFromEuler(new THREE.Euler(v(5) * 6, v(6) * 6, v(7) * 6));
      const z = 0.25 + v(8) ** 3 * 1.7;
      x.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.set(z, z * (0.6 + v(9) * 0.5), z)));
      x.setColorAt(i, c.set(s[Math.floor(v(10) * 4)]!));
    }
    x.frustumCulled = false;
    const mines = new THREE.InstancedMesh(models().station, flat(PAPER, { emissive: new THREE.Color(SIGNAL), emissiveIntensity: 0.25 }), 10);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + u(100 + i);
      mines.setMatrixAt(i, this.m.compose(this.p.set(Math.cos(a) * b.orbit, 0.6, Math.sin(a) * b.orbit), this.q.identity(), this.s.setScalar(1.1)));
    }
    mines.count = 0;
    mines.frustumCulled = false;
    this.beltMines = mines;
    b.group.add(x, mines);
  }

  // ---------------------------------------------------------------- what people made of it

  update(s: State, tick: number): void {
    if (!this.world || this.index < 0) return;
    const i = this.index;
    const own = s.owner[i]!;
    const civ = own >= 0 ? s.civs[own]! : null;
    const blight = civ?.origin === 'blight' ? civ.root : '';
    const live = civ && !blight ? civ : null;
    const share = live ? spread(this.bodies.map((b) => b.planet), s.pop[i]!, live.tech) : this.bodies.map(() => 0);
    const ruin = s.ruin[i]!;
    const works = s.works.filter((w) => w.sys === i);
    const foe = s.occ[i]!;
    let front = foe >= 0 ? foe : -1;
    if (live && front < 0)
      for (const w of s.wars) {
        const side = w.sa.includes(own) ? w.sb : w.sb.includes(own) ? w.sa : null;
        if (side) for (const j of this.world.galaxy.lanes[i]!) if (side.includes(s.occ[j]! >= 0 ? s.occ[j]! : s.owner[j]!)) front = s.occ[j]! >= 0 ? s.occ[j]! : s.owner[j]!;
      }
    this.bodies.forEach((b, k) => {
      b.people = share[k]!;
      b.level = live ? levelOf(b.planet, b.people, s.dev[i]!, live.tech) : 0;
      if (b.mat) {
        const u = b.mat.uniforms;
        const want = [0, 0.14, 0.34, 0.58, 0.8, 1][b.level]! * (s.sick[i]! > 0 ? 0.72 : 1);
        u.uCity!.value = want;
        u.uRuin!.value = b.planet.type === 'giant' || b.planet.type === 'ringed' ? 0 : ruin;
        u.uBlight!.value = blight === 'swarm' ? 1 : blight === 'machine' ? 2 : blight === 'breach' ? 3 : 0;
        if (live) (u.uInk!.value as THREE.Vector3).set(...rgb(inkOf(live)));
      }
    });
    const site = this.world.galaxy.stars[i]!.site && !s.dug[i];
    const key = [own, live ? inkOf(live) : '', this.bodies.map((b) => b.level).join(''), works.map((w) => `${w.type}${w.done >= 0 ? 'x' : Math.floor((330 - w.need) / 33)}`).join(), front, blight, site].join('|');
    void tick;
    if (key === this.key) return;
    this.key = key;
    this.construct(live ? inkOf(live) : PAPER, works, site, live ? peopleOf(s.civs, own).key : 0, live ? styleOf(s.civs, own) : 0);
    const enemy = front >= 0 && s.civs[front]!.origin !== 'blight' ? peopleOf(s.civs, front).key : this.world.seed;
    this.siege.geometry = ships.get(yardOf(enemy).warship);
    this.siege.count = front >= 0 ? (foe >= 0 ? 26 : 14) : blight ? 30 : 0;
    const c = new THREE.Color(front >= 0 ? mixHex(inkOf(s.civs[front]), INKDARK, 0.15) : '#05071a');
    for (let k = 0; k < this.siege.count; k++) this.siege.setColorAt(k, c);
    if (this.siege.instanceColor) this.siege.instanceColor.needsUpdate = true;
  }

  private construct(ink: string, works: State['works'], site: boolean, people: number, style: number): void {
    const M = models();
    const yard = yardOf(people);
    this.traffic.geometry = ships.get(yard.freighter);
    const metal = mixHex(ink, PAPER, 0.62);
    this.tags = [];
    this.lines = [];
    const homes: number[] = [];
    this.bodies.forEach((b, k) => {
      this.clear(b.build);
      this.clear(b.ground);
      const L = b.level;
      if (b.planet.type === 'belt') {
        if (this.beltMines) this.beltMines.count = [0, 3, 6, 8, 10, 10][L]!;
        if (L) homes.push(k);
        return;
      }
      if (!L) return;
      homes.push(k);
      const put = (g: THREE.BufferGeometry, r: number, size: number, i: number, n: number, lean: number, color = metal) => {
        const arm = new THREE.Group();
        arm.rotation.set(lean, (i / n) * Math.PI * 2, lean * 0.6);
        const x = new THREE.Mesh(g, flat(color, { emissive: new THREE.Color(color), emissiveIntensity: 0.22 }));
        x.position.x = r;
        x.scale.setScalar(size);
        arm.add(x);
        arm.userData.spin = 0.5 / Math.sqrt(r / b.r) / (1 + i * 0.13);
        b.build.add(arm);
      };
      const sats = [0, 2, 4, 7, 11, 16][L]!;
      const unit = 0.09 * b.r + 0.12;
      for (let i = 0; i < sats; i++) put(satellites.get(yard.satellites[(i + k) % Math.min(yard.satellites.length, 1 + L)]!), b.r * (1.26 + (i % 4) * 0.12), unit * (0.85 + ((i * 5 + k) % 4) * 0.16), i, sats, ((i * 1.7) % 1.3) - 0.6);
      const docks = [0, 0, 1, 3, 4, 6][L]!;
      for (let i = 0; i < docks; i++) put(stations.get(yard.stations[(i + k) % yard.stations.length]!), b.r * (1.72 + (i % 2) * 0.2), unit * (1.35 + ((i + k) % 3) * 0.3), i, docks, 0.22 - (i % 3) * 0.2, i % 2 ? metal : PAPER);
      this.settle(b, k, style, ink, people);
      if (L >= 4) {
        // First a few docks, then an unbroken ring, tied to the ground by towers.
        const arcs = L === 5 ? 1 : 5;
        for (let i = 0; i < arcs; i++) {
          const long = L === 5 ? Math.PI * 2 : 0.7;
          const g = new THREE.TorusGeometry(b.r * 1.46, b.r * 0.036, 6, L === 5 ? 90 : 18, long);
          g.rotateX(Math.PI / 2);
          const x = new THREE.Mesh(g, flat(i % 2 ? ink : PAPER, { emissive: new THREE.Color(PAPER), emissiveIntensity: 0.18 }));
          x.rotation.y = (i / arcs) * Math.PI * 2;
          b.build.add(x);
        }
        if (L === 5) {
          const g = new THREE.TorusGeometry(b.r * 1.56, b.r * 0.018, 5, 90);
          g.rotateX(Math.PI / 2);
          b.build.add(new THREE.Mesh(g, flat(ink, { emissive: new THREE.Color(ink), emissiveIntensity: 0.3 })));
          for (let i = 0; i < 6; i++) {
            const t = new THREE.CylinderGeometry(b.r * 0.012, b.r * 0.022, b.r * 0.5, 5);
            t.rotateZ(Math.PI / 2);
            t.translate(b.r * 1.22, 0, 0);
            const x = new THREE.Mesh(t, flat(PAPER));
            x.rotation.y = (i / 6) * Math.PI * 2;
            b.build.add(x);
          }
        }
      }
    });
    // Freighters between inhabited worlds.
    const hub = homes.includes(this.main) ? this.main : homes[0];
    if (hub !== undefined)
      for (const k of homes)
        if (k !== hub) {
          const n = 1 + Math.min(this.bodies[k]!.level, this.bodies[hub]!.level) * 2;
          for (let j = 0; j < n && this.lines.length < 60; j++) this.lines.push({ a: hub, b: k, k: j / n });
        }

    this.clear(this.works);
    const home = this.bodies[this.main]!;
    for (const w of works) {
      const part = w.done >= 0 ? 1 : Math.max(0.08, Math.min(0.94, (330 - w.need) / 330));
      if (w.type === 'dyson') {
        const n = 340;
        const r = this.sun!.scale.x * 1.42;
        const x = new THREE.InstancedMesh(M.panel, flat(mixHex(ink, PAPER, 0.35), { side: THREE.DoubleSide, emissive: new THREE.Color(ink), emissiveIntensity: 0.25 }), n);
        let c = 0;
        for (let i = 0; i < n * part; i++) {
          const y = 1 - (2 * (i + 0.5)) / n;
          // Leave gaps along two belts, or the star would be lost behind it.
          if (Math.abs(Math.abs(y) - 0.33) < 0.1) continue;
          const a = i * 2.399963;
          const q = Math.sqrt(1 - y * y);
          this.p.set(Math.cos(a) * q, y, Math.sin(a) * q);
          this.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.p);
          this.p.multiplyScalar(r);
          x.setMatrixAt(c++, this.m.compose(this.p, this.q, this.s.setScalar(r * 0.205)));
        }
        x.count = c;
        x.userData.spinY = 0.05;
        this.works.add(x);
        this.tags.push({ at: new THREE.Vector3(0, 0, 0), r: r * 1.05, planet: -1, work: 'dyson' });
      } else if (w.type === 'ring') {
        const g = new THREE.CylinderGeometry(home.r * 2.5, home.r * 2.5, home.r * 0.55, 96, 1, true, 0, Math.PI * 2 * part);
        const band = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: windows(ink), side: THREE.DoubleSide, emissive: new THREE.Color('#ffe39a'), emissiveMap: windows(ink, true), emissiveIntensity: 0.9 }));
        band.userData.follow = this.main;
        band.userData.spinY = 0.16;
        band.rotation.x = 0.34;
        this.works.add(band);
        this.tags.push({ at: home.group.position, r: home.r * 2.6, planet: -1, work: 'ring' });
      } else if (w.type === 'gate') {
        const far = this.extent * 0.93;
        const g = new THREE.Group();
        const a = hash(this.world!.seed, this.index, 9) % 628 / 100;
        g.position.set(Math.cos(a) * far, 0, Math.sin(a) * far);
        g.lookAt(0, 0, 0);
        g.add(new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.7, 8, 60, Math.PI * 2 * part), flat(PAPER, { emissive: new THREE.Color(PAPER), emissiveIntensity: 0.3 })));
        for (let i = 0; i < 8; i++) {
          const x = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 1.3), flat(ink, { emissive: new THREE.Color(ink), emissiveIntensity: 0.3 }));
          const t = (i / 8) * Math.PI * 2;
          x.position.set(Math.cos(t) * 6.6, Math.sin(t) * 6.6, 0);
          x.rotation.z = t + Math.PI / 2;
          if (i / 8 <= part) g.add(x);
        }
        if (part === 1)
          for (const [r0, r1, o] of [[0, 2.4, 0.95], [2.4, 4.2, 0.55], [4.2, 5.8, 0.25]] as const) g.add(new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48), new THREE.MeshBasicMaterial({ color: SIGNAL, transparent: true, opacity: o, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })));
        this.works.add(g);
        this.tags.push({ at: g.position, r: 7.4, planet: -1, work: 'gate' });
      } else {
        const g = new THREE.Group();
        const n = w.type === 'citadel' ? 7 : 1;
        for (let i = 0; i < n; i++) {
          if (i / n >= part) break;
          const x = new THREE.Mesh(w.type === 'citadel' ? M.fort : M.archive, flat(PAPER, { emissive: new THREE.Color(PAPER), emissiveIntensity: 0.25 }));
          const t = (i / n) * Math.PI * 2;
          const r = home.r * (n > 1 ? 3.1 : 2.9);
          x.position.set(Math.cos(t) * r, n > 1 ? 0 : home.r * 0.5, Math.sin(t) * r);
          x.scale.setScalar(home.r * (n > 1 ? 0.42 : 0.85));
          g.add(x);
        }
        g.userData.follow = this.main;
        g.userData.spinY = n > 1 ? 0.09 : 0.05;
        this.works.add(g);
        this.tags.push({ at: home.group.position, r: home.r * 3.3, planet: -1, work: w.type });
      }
    }
    if (site) {
      const x = new THREE.Mesh(M.monolith, new THREE.MeshBasicMaterial({ color: SIGNAL, toneMapped: false }));
      x.scale.setScalar(home.r * 0.9);
      const g = new THREE.Group();
      x.position.set(home.r * 1.7, home.r * 0.4, 0);
      g.add(x);
      g.userData.follow = this.main;
      g.userData.spinY = 0.12;
      this.works.add(g);
    }
  }

  /**
   * Put cities on the ground. Their places come from the world itself and are filled in the same order every
   * time, so the first town of a colony is still there, larger, when the whole world has become a city.
   */
  private settle(b: Body, k: number, style: number, ink: string, people: number): void {
    const L = b.level;
    const gas = b.planet.type === 'giant' || b.planet.type === 'ringed';
    const want = gas ? [0, 1, 2, 4, 6, 8][L]! : [0, 1, 3, 7, 13, 24][L]!;
    const rnd = (c: number, n: number) => hash(this.world?.seed ?? 1, this.index * 64 + k, c, n) / 4294967296;
    const places: { n: THREE.Vector3; sea: boolean }[] = [];
    const apart = L === 5 ? 0.3 : 0.36;
    for (let c = 0; c < 420 && places.length < want; c++) {
      const y = (rnd(c, 1) * 2 - 1) * 0.86;
      const a = rnd(c, 2) * Math.PI * 2;
      const q = Math.sqrt(1 - y * y);
      const n = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
      const land = gas ? -1 : landAt(b.planet.type, b.seed, n);
      // Dry land first. When it runs out, build on the water.
      if (!gas && land < 0.012 && c < 170) continue;
      if (places.some((p) => p.n.distanceTo(n) < apart)) continue;
      places.push({ n, sea: gas || land < 0 });
    }
    const kinds = buildings(style);
    const list: { m: THREE.Matrix4; c: string }[][] = kinds.map(() => []);
    const rafts: THREE.Matrix4[] = [];
    const accents = ['#ffd23d', '#ff8f6b', '#8fe0b8', '#9fc4ff', '#f3a6d6', '#fff1c4'];
    const paint = [PAPER, mixHex(ink, PAPER, 0.7), mixHex(ink, PAPER, 0.4), mixHex(ink, INKDARK, 0.18), accents[people % accents.length]!];
    const up = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3();
    const fore = new THREE.Vector3();
    places.forEach(({ n, sea }, c) => {
      const float = gas ? 1.07 : 1;
      side.crossVectors(n, Math.abs(n.y) < 0.9 ? up : side.set(1, 0, 0).clone()).normalize();
      fore.crossVectors(side, n);
      // The oldest cities are the largest.
      const rank = 1 - c / Math.max(want, 1);
      const count = Math.round((3 + L * 1.6) * (0.55 + rank * 0.75) + rnd(c, 3) * 3);
      const unit = (gas ? 0.042 : 0.052) * b.r * (0.82 + rnd(c, 4) * 0.36);
      const squeeze = 0.75 + rnd(c, 5) * 0.6;
      for (let i = 0; i < count; i++) {
        const v = rnd(c, 10 + i);
        const d = unit * 1.12 * Math.sqrt(i) * (0.85 + v * 0.3);
        const a = i * 2.399963 + rnd(c, 6) * 6.28;
        const p = n.clone().multiplyScalar(b.r).addScaledVector(side, Math.cos(a) * d * squeeze).addScaledVector(fore, (Math.sin(a) * d) / squeeze).normalize();
        const kind = i === 0 ? (L >= 4 && (c < 4 || L === 5) ? 3 : L >= 3 ? 2 : L >= 2 ? 1 : 0) : i < count * 0.35 ? (L >= 3 && v > 0.4 ? 2 : 1) : v > 0.72 ? 1 : 0;
        const size = unit * (kind === 3 ? 0.95 : 0.8 + v * 0.45) * (sea ? 0.92 : 1);
        const q = new THREE.Quaternion().setFromUnitVectors(up, p).multiply(new THREE.Quaternion().setFromAxisAngle(up, rnd(c, 7) * 6.28 + (v > 0.8 ? 0.78 : 0)));
        list[kind]!.push({ m: new THREE.Matrix4().compose(p.multiplyScalar(b.r * float), q, new THREE.Vector3(size, size * (0.8 + rnd(c, 40 + i) * 0.55), size)), c: kind === 3 ? paint[i % 2 ? 1 : 4]! : paint[Math.floor(v * 4.99) === 4 && v < 0.93 ? 1 : Math.floor(v * 4.99)]! });
      }
      if (sea) {
        const r = unit * 1.12 * Math.sqrt(count) * 1.05;
        rafts.push(new THREE.Matrix4().compose(n.clone().multiplyScalar(b.r * float), new THREE.Quaternion().setFromUnitVectors(up, n), new THREE.Vector3(r, unit, r)));
      }
    });
    const put = (g: THREE.BufferGeometry, ms: { m: THREE.Matrix4; c: string }[]) => {
      if (!ms.length) return;
      const x = new THREE.InstancedMesh(g, flat('#ffffff', { side: THREE.DoubleSide, emissive: new THREE.Color('#ffdf9a'), emissiveIntensity: 0.1 }), ms.length);
      const col = new THREE.Color();
      ms.forEach(({ m, c }, i) => {
        x.setMatrixAt(i, m);
        x.setColorAt(i, col.set(c));
      });
      x.frustumCulled = false;
      b.ground.add(x);
    };
    kinds.forEach((g, i) => put(g, list[i]!));
    put(raft(), rafts.map((m) => ({ m, c: mixHex(ink, PAPER, 0.5) })));
  }

  // ---------------------------------------------------------------- drawing

  /** Where a world is right now. */
  place(k: number, out = new THREE.Vector3()): THREE.Vector3 {
    const b = this.bodies[k]!;
    const a = b.phase + this.time * b.speed;
    return b.planet.type === 'belt' ? out.set(b.orbit, 0, 0) : out.set(Math.cos(a) * b.orbit, 0, Math.sin(a) * b.orbit);
  }

  frame(dt: number, camera: THREE.PerspectiveCamera, chosen: number, px: number): void {
    this.time += dt;
    const t = this.time;
    if (this.sun) {
      (this.sun.material as THREE.ShaderMaterial).uniforms.uTime!.value = t;
      this.corona!.quaternion.copy(camera.quaternion);
      this.corona!.rotateZ(t * 0.03);
    }
    this.bodies.forEach((b, k) => {
      if (b.planet.type === 'belt') {
        b.group.rotation.y = -t * b.speed;
        return;
      }
      this.place(k, b.group.position);
      b.ball!.rotation.y = t * (b.planet.type === 'giant' || b.planet.type === 'ringed' ? 0.16 : 0.09) + b.phase;
      b.ground.rotation.y = b.ball!.rotation.y;
      const u = b.mat!.uniforms;
      (u.uCenter!.value as THREE.Vector3).copy(b.group.position);
      u.uTime!.value = t;
      u.uFine!.value = camera.position.distanceTo(b.group.position) < b.r * 9 ? 1 : 0;
      for (const x of b.group.children) {
        const d = x.userData as { moon?: boolean; far: number; phase: number; speed: number; lean: number; mat: THREE.ShaderMaterial };
        if (!d.moon) continue;
        const a = d.phase + t * d.speed;
        x.position.set(Math.cos(a) * d.far, Math.sin(a) * d.far * d.lean, Math.sin(a) * d.far);
        (d.mat.uniforms.uCenter!.value as THREE.Vector3).copy(b.group.position).add(x.position);
      }
      for (const x of b.build.children) if (x.userData.spin) x.rotation.y += dt * (x.userData.spin as number);
      if (b.level === 5) b.build.rotation.y += dt * 0.03;
    });
    for (const x of this.works.children) {
      if (x.userData.follow !== undefined) x.position.copy(this.bodies[x.userData.follow as number]!.group.position);
      if (x.userData.spinY) x.rotation.y += dt * (x.userData.spinY as number);
    }

    const size = Math.max(0.55, Math.min(1.5, px * 7));
    let n = 0;
    for (const l of this.lines) {
      const u = (t * 0.045 + l.k) % 1;
      const go = u < 0.5;
      const v = go ? u * 2 : 2 - u * 2;
      const a = this.near(l.a, l.k, this.p);
      const b = this.near(l.b, l.k, this.look);
      const x = a.x + (b.x - a.x) * v;
      const z = a.z + (b.z - a.z) * v;
      const lift = Math.sin(v * Math.PI) * (3 + l.k * 5);
      const dx = (b.x - a.x) * (go ? 1 : -1);
      const dz = (b.z - a.z) * (go ? 1 : -1);
      this.q.setFromAxisAngle(this.s.set(0, 1, 0), Math.atan2(dx, dz));
      this.traffic.setMatrixAt(n++, this.m.compose(new THREE.Vector3(x, lift, z), this.q, this.s.setScalar(size)));
    }
    this.traffic.count = n;
    this.traffic.instanceMatrix.needsUpdate = true;

    if (this.siege.count && this.bodies[this.main]) {
      const home = this.bodies[this.main]!;
      for (let i = 0; i < this.siege.count; i++) {
        const a = (i / this.siege.count) * Math.PI * 2 * 3 + t * 0.35;
        const r = home.r * (2.1 + ((i * 7) % 5) * 0.32);
        const y = Math.sin(a * 1.3 + i) * home.r * 0.7;
        this.p.set(home.group.position.x + Math.cos(a) * r, y, home.group.position.z + Math.sin(a) * r);
        this.q.setFromAxisAngle(this.s.set(0, 1, 0), -a);
        this.siege.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(home.r * 0.16 + 0.35)));
      }
      this.siege.instanceMatrix.needsUpdate = true;
    }

    const c = this.bodies[chosen];
    this.mark.visible = !!c && c.planet.type !== 'belt' && px > c.r / 60;
    if (this.mark.visible) {
      this.mark.position.copy(c!.group.position);
      this.mark.quaternion.copy(camera.quaternion);
      this.mark.scale.setScalar(Math.max(c!.r * 1.35, c!.r + px * 9));
    }
  }

  /** A point just off a world, or somewhere along a belt. */
  private near(k: number, u: number, out: THREE.Vector3): THREE.Vector3 {
    const b = this.bodies[k]!;
    if (b.planet.type !== 'belt') return out.copy(b.group.position);
    const a = u * 6.28 + 1;
    return out.set(Math.cos(a) * b.orbit, 0, Math.sin(a) * b.orbit);
  }

  /** The world under the pointer, or -1. `px` is the size of a pixel at the distance being looked at. */
  pick(ray: THREE.Ray, px: number): number {
    let best = -1;
    let d = Infinity;
    this.bodies.forEach((b, k) => {
      if (b.planet.type === 'belt') return;
      const s = new THREE.Sphere(b.group.position, Math.max(b.r * 1.15, px * 16));
      const hit = ray.intersectSphere(s, this.look);
      if (hit && hit.distanceTo(ray.origin) < d) {
        d = hit.distanceTo(ray.origin);
        best = k;
      }
    });
    if (best >= 0) return best;
    const belt = this.bodies.findIndex((b) => b.planet.type === 'belt');
    if (belt >= 0) {
      const p = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), this.look);
      if (p && Math.abs(Math.hypot(p.x, p.z) - this.bodies[belt]!.orbit) < 3.6) return belt;
    }
    return -1;
  }
}

const papers = new Map<string, THREE.CanvasTexture>();
/** Rows of windows for the inside and outside of a ring habitat. */
const windows = (ink: string, lights = false): THREE.CanvasTexture => {
  const key = `${ink}${lights}`;
  let t = papers.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 64;
  const x = c.getContext('2d')!;
  x.fillStyle = lights ? '#000' : PAPER;
  x.fillRect(0, 0, 1024, 64);
  if (!lights) {
    x.fillStyle = ink;
    x.fillRect(0, 0, 1024, 9);
    x.fillRect(0, 55, 1024, 9);
    x.fillStyle = mixHex(ink, DEEP, 0.3);
    for (let i = 0; i < 16; i++) x.fillRect(i * 64, 9, 5, 46);
  }
  let s = 5;
  for (let i = 0; i < 260; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    const px = (s >>> 8) % 1016;
    const py = 14 + ((s >>> 20) % 4) * 10;
    x.fillStyle = lights ? '#fff' : mixHex(PAPER, INKDARK, 0.45);
    x.fillRect(px, py, 5, 4);
  }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  papers.set(key, t);
  return t;
};
