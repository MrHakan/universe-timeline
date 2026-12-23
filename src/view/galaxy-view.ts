import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { Timeline } from '../sim/timeline';
import { TPY, YEAR0, type Ev, type State, type WorkType } from '../sim/types';
import { CORNERS, makeCells, type Cells } from './cells';
import { Core, type Overlay } from './core';
import { Letters, displayFont } from './lettering';
import type { Level } from '../lore/planets';
import { Life } from './life';
import { SystemScene } from './system';
import { UniverseScene } from './universe-scene';
import type { Cosmos } from '../sim/cosmos';
import { memberOf } from '../sim/universe';
import { DEEP, GROUND, INKDARK, PAPER, rgb, SIGNAL, STAR_TINT, WAR } from './palette';

export type { Overlay };
export type ViewName = 'map' | 'core';
/** How far in we are. */
export type Depth = 'universe' | 'galaxy' | 'system';
export interface Named {
  title: string;
  sub: string;
}
export interface Pick {
  star: number;
  /** Moment that was pointed at: the present on the map, the past on the side of the body. */
  tick: number;
  x: number;
  y: number;
}
export interface Shown {
  timeline: Timeline;
  tick: number;
  state: State;
  overlay: Overlay;
  civ: number;
  faith: number;
  star: number;
  playing: boolean;
  /** World in focus inside a system, or -1. */
  planet: number;
  cosmos: Cosmos;
  nameOf: (civ: number) => string;
  worldName: (star: number, planet: number, level: Level) => Named;
  workName: (work: string) => string;
  galaxyName: (k: number) => Named;
}
interface Hooks {
  pick(p: Pick | null): void;
  hover(p: Pick | null): void;
  user(): void;
  /** We have arrived somewhere else. */
  depth(d: Depth, star: number): void;
  planet(k: number): void;
  /** Halfway through the jump to another galaxy: time to open its history. */
  galaxy(k: number): void;
}
export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const FOV = 32;
const RIM = 111;
const GALAXY_RANK = 50;
const near = (a: { x: number; y: number } | null, b: { x: number; y: number }, r: number): boolean => !!a && Math.hypot(a.x - b.x, a.y - b.y) < r;
const color = (h: string) => new THREE.Color(h);

const STAR_VERT = /* glsl */ `
in vec2 aAt; in vec4 aLook; in vec3 aTint;
uniform float uPx;
out vec2 vUv; out vec4 vLook; out vec3 vTint;
void main() {
  float r = max(aLook.y, aLook.z * uPx);
  vUv = position.xy; vLook = aLook; vTint = aTint;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(aAt.x + position.x * r, .09 + aLook.w * .02, aAt.y - position.y * r, 1.);
}`;
const STAR_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv; in vec4 vLook; in vec3 vTint;
uniform vec3 uDark, uPaper, uSignal;
out vec4 o;
void main() {
  float d = length(vUv), w = fwidth(d);
  float kind = vLook.x;
  if (kind < .5) { // nobody's
    float a = 1. - smoothstep(.55 - w, .55 + w, d);
    o = vec4(vTint, a * .95);
  } else if (kind < 1.5) { // settled
    float a = 1. - smoothstep(.5 - w, .5 + w, d);
    o = vec4(uDark, a * .85);
  } else if (kind < 2.5) { // a capital: a five-pointed star, as in any atlas
    float t = atan(vUv.x, vUv.y);
    float k = 6.2831853 / 5.;
    t = abs(mod(t + k * .5, k) - k * .5);
    vec2 p = d * vec2(sin(t), cos(t));
    vec2 a1 = vec2(0., .92), b1 = .40 * vec2(sin(k * .5), cos(k * .5));
    vec2 e = b1 - a1;
    float s = (e.y * (p.x - a1.x) - e.x * (p.y - a1.y)) / length(e);
    float f = fwidth(s);
    o = vec4(uDark, smoothstep(-f, f, s));
  } else { // chosen
    float a = smoothstep(.80 - w, .80, d) * (1. - smoothstep(.96 - w, .96, d));
    o = vec4(uSignal, a);
  }
  if (o.a < .01) discard;
}`;

const PING_VERT = /* glsl */ `
in vec2 aAt; in vec4 aPing; in vec3 aTint; // start, life, size
uniform float uTime;
out vec2 vUv; out float vK; out vec3 vTint;
void main() {
  vK = clamp((uTime - aPing.x) / aPing.y, 0., 1.);
  float r = aPing.z * (.25 + .75 * (1. - pow(1. - vK, 3.)));
  vUv = position.xy; vTint = aTint;
  vec4 p = vec4(aAt.x + position.x * r, .2, aAt.y - position.y * r, 1.);
  gl_Position = vK >= 1. || aPing.y <= 0. ? vec4(2., 2., 2., 0.) : projectionMatrix * modelViewMatrix * p;
}`;
const PING_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv; in float vK; in vec3 vTint;
out vec4 o;
void main() {
  float d = length(vUv), w = fwidth(d);
  float th = mix(.34, .03, vK);
  float a = smoothstep(.98 - th - w, .98 - th, d) * (1. - smoothstep(.98 - w, .98, d));
  o = vec4(vTint, a * (1. - vK * vK));
  if (o.a < .01) discard;
}`;

export class GalaxyView {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 4000);
  private readonly controls: OrbitControls;
  private cells!: Cells;
  private core: Core | null = null;
  private life: Life | null = null;
  private lifeTime = -9;
  private lifeKey = '';
  private stars: THREE.Mesh | null = null;
  private lanes: THREE.LineSegments | null = null;
  private inner: THREE.LineSegments | null = null;
  private readonly fixed = new THREE.Group();
  private readonly works = new THREE.Group();
  private worksKey = '';
  private readonly names = new Map<number, Letters>();
  private readonly pole: THREE.LineSegments;
  private readonly poleLabels: HTMLElement[] = [];
  private readonly nodeLabels: HTMLElement[] = [];
  private readonly starLabels: HTMLElement[] = [];
  private threadLine: Line2 | null = null;
  private threadIds: number[] = [];
  private threadText: { year: string; title: string }[] = [];
  private threadKey = '';
  private readonly pings: THREE.Mesh;
  private pingAt = 0;
  private world: Timeline['world'] | null = null;
  private last: Shown | null = null;
  private paintKey = '';
  private nameTick = -99;
  private nameTime = -9;
  private nameAz = 9;
  private time = 0;
  private wake = 0;
  private fly: { t: number; ms: number; from: Pose; to: Pose } | null = null;
  private insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
  private w = 1;
  private h = 1;
  private ratio = 1;
  private slow = 0;
  private scale = 0.05;
  private ghost = 0;
  view: ViewName = 'map';
  still = false;
  depth: Depth = 'galaxy';
  private sys: SystemScene | null = null;
  private sysAt = -9;
  private sysKey = '';
  private planet = -1;
  private readonly followed = new THREE.Vector3();
  private uni: UniverseScene | null = null;
  private uniAt = -9;
  private uniKey = '';
  /** Have all histories reached the moment being looked at? */
  private written = false;
  private hop: { t: number; half: boolean; swap: () => void } | null = null;
  /** What was asked for while a jump was still under way. */
  private next: (() => void) | null = null;
  private readonly veil = document.createElement('div');
  private readonly tagLabels: HTMLElement[] = [];
  /** When somebody last zoomed by hand. Only then does distance carry us through to another layer. */
  private zoomed = -1e9;

  constructor(
    private readonly host: HTMLElement,
    private readonly layer: HTMLElement,
    private readonly hooks: Hooks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(color(GROUND));
    host.appendChild(this.renderer.domElement);
    this.veil.className = 'veil';
    host.appendChild(this.veil);
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.12, zoomToCursor: true, screenSpacePanning: false, minDistance: 20, maxDistance: 1600, minPolarAngle: 0.02, maxPolarAngle: 1.52, zoomSpeed: 1.9, rotateSpeed: 0.7 });
    this.controls.addEventListener('start', () => {
      this.fly = null;
      this.hooks.user();
    });
    this.controls.addEventListener('change', () => this.stir());
    this.scene.add(this.fixed, this.works);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8090d0, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-60, 90, 80);
    this.scene.add(sun);
    this.pole = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: PAPER, transparent: true, opacity: 0 }));
    this.pole.frustumCulled = false;
    this.scene.add(this.pole);
    this.pings = this.makePings();
    this.scene.add(this.pings);
    this.listen();
  }

  get width(): number {
    return this.w;
  }

  /** Close enough that single stars matter more than whole civilizations. */
  get near(): boolean {
    return (2 * Math.tan((FOV * Math.PI) / 360) * this.camera.position.distanceTo(this.controls.target)) / this.h < 0.2;
  }

  /** Something changed: draw for a little while. */
  stir(ms = 400): void {
    this.wake = Math.max(this.wake, ms);
  }

  // ---------------------------------------------------------------- building

  load(t: Timeline): void {
    if (this.world === t.world) return;
    if (this.world && this.depth !== 'galaxy') {
      this.home();
      this.preset(this.view, 0);
    }
    this.world = t.world;
    const g = t.world.galaxy;
    this.core?.dispose();
    if (this.core) this.scene.remove(this.core.mesh);
    for (const l of this.names.values()) {
      this.scene.remove(l.mesh);
      l.dispose();
    }
    this.names.clear();
    this.cells = makeCells(g);
    this.core = new Core(this.cells, g.stars);
    this.scene.add(this.core.mesh);
    if (this.life) {
      this.scene.remove(this.life.group);
      this.life.dispose();
    }
    this.life = new Life(g, this.cells, t.world.seed);
    this.lifeKey = '';
    this.scene.add(this.life.group);
    this.paintKey = '';
    this.nameTick = -99;
    this.worksKey = '';
    this.buildStars();
    this.buildLanes();
    if (!this.fixed.children.length) this.buildChart();
    this.stir();
  }

  private buildStars(): void {
    if (this.stars) {
      this.scene.remove(this.stars);
      this.stars.geometry.dispose();
    }
    const n = this.world!.galaxy.stars.length + 1;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
    g.instanceCount = n;
    const v = (h: string) => new THREE.Vector3(...rgb(h));
    this.stars = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, transparent: true, depthWrite: false,
      uniforms: { uPx: { value: 0.1 }, uDark: { value: v(INKDARK) }, uPaper: { value: v(PAPER) }, uSignal: { value: v(SIGNAL) } },
    }));
    this.stars.frustumCulled = false;
    this.stars.renderOrder = 4;
    this.scene.add(this.stars);
  }

  private buildLanes(): void {
    for (const l of [this.lanes, this.inner])
      if (l) {
        this.scene.remove(l);
        l.geometry.dispose();
      }
    const g = this.world!.galaxy;
    const pts: number[] = [];
    g.lanes.forEach((l, i) =>
      l.forEach((j) => {
        if (j > i) pts.push(g.stars[i]!.x, 0, g.stars[i]!.z, g.stars[j]!.x, 0, g.stars[j]!.z);
      }),
    );
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.lanes = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#8fa0e8', transparent: true, opacity: 0.42 }));
    this.lanes.position.y = -0.12;
    this.inner = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: INKDARK, transparent: true, opacity: 0.17, depthWrite: false }));
    this.inner.position.y = 0.06;
    this.inner.renderOrder = 2;
    this.scene.add(this.lanes, this.inner);
  }

  /** The furniture of a star chart: distance rings, spokes, degrees of galactic longitude, and distant stars. */
  private buildChart(): void {
    const pts: number[] = [];
    const ring = (r: number, k = 180) => {
      for (let i = 0; i < k; i++) {
        const a = (i / k) * Math.PI * 2;
        const b = ((i + 1) / k) * Math.PI * 2;
        pts.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(b) * r, 0, Math.sin(b) * r);
      }
    };
    [25, 50, 75, 100, RIM - 1.2, RIM].forEach((r) => ring(r));
    for (let d = 0; d < 360; d += 2) {
      const a = (d / 180) * Math.PI;
      const long = d % 30 === 0;
      const r0 = long ? 25 : RIM - (d % 10 === 0 ? 3.4 : 1.2);
      pts.push(Math.cos(a) * r0, 0, Math.sin(a) * r0, Math.cos(a) * RIM, 0, Math.sin(a) * RIM);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#7f92e6', transparent: true, opacity: 0.32 }));
    lines.position.y = -0.2;
    this.fixed.add(lines);

    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 256;
    const x = c.getContext('2d')!;
    x.font = displayFont(50, 'condensed', 500);
    x.fillStyle = '#a9b7f2';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    for (let i = 0; i < 12; i++) x.fillText(`${i * 30}°`, (i % 6) * 170 + 85, i < 6 ? 64 : 192);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    for (let i = 0; i < 12; i++) {
      const p = new THREE.PlaneGeometry(12, 9);
      const u0 = ((i % 6) * 170) / 1024;
      const v0 = i < 6 ? 0.5 : 0;
      const uv = p.attributes.uv!;
      for (let k = 0; k < 4; k++) uv.setXY(k, u0 + uv.getX(k) * (170 / 1024), v0 + uv.getY(k) * 0.5);
      p.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(p, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
      const a = (i / 6) * Math.PI;
      m.position.set(Math.cos(a) * (RIM + 5.5), -0.1, Math.sin(a) * (RIM + 5.5));
      m.userData.spin = true;
      this.fixed.add(m);
    }

    const far: number[] = [];
    const tint: number[] = [];
    let s = 7;
    const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
    for (let i = 0; i < 900; i++) {
      const u = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const k = Math.sqrt(1 - u * u) * 1500;
      far.push(Math.cos(a) * k, u * 1500, Math.sin(a) * k);
      const v = 0.35 + rnd() * 0.45;
      tint.push(...rgb('#aebcf5').map((q, j) => q * v + rgb(GROUND)[j]! * (1 - v)));
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(far, 3));
    pg.setAttribute('color', new THREE.Float32BufferAttribute(tint.map((v) => new THREE.Color().setRGB(v, 0, 0, THREE.SRGBColorSpace).r), 3));
    this.fixed.add(new THREE.Points(pg, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true })));
  }

  private makePings(): THREE.Mesh {
    const n = 24;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('aPing', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
    g.instanceCount = n;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: PING_VERT, fragmentShader: PING_FRAG, transparent: true, depthWrite: false, depthTest: false, uniforms: { uTime: { value: 0 } } }));
    m.frustumCulled = false;
    m.renderOrder = 8;
    return m;
  }

  /** A ring spreading from the place where something just happened. */
  ping(e: Ev): void {
    if (e.sys < 0 || !this.world) return;
    const s = this.world.galaxy.stars[e.sys]!;
    const g = (this.pings.geometry as THREE.InstancedBufferGeometry).attributes;
    const i = this.pingAt++ % 24;
    const hot = e.kind === 'take' || e.kind === 'capital' || e.kind === 'war' || e.kind === 'blightFall' || e.kind === 'blight' || e.kind === 'annex' || e.kind === 'shatter';
    (g.aAt as THREE.InstancedBufferAttribute).setXY(i, s.x, s.z);
    (g.aPing as THREE.InstancedBufferAttribute).setXYZW(i, this.time, 0.9 + e.imp * 0.25, 4 + e.imp * e.imp * 0.9, 0);
    (g.aTint as THREE.InstancedBufferAttribute).setXYZ(i, ...rgb(e.kind === 'act' ? SIGNAL : hot ? WAR : PAPER));
    for (const k of ['aAt', 'aPing', 'aTint']) g[k]!.needsUpdate = true;
    this.stir(2600);
  }

  // ---------------------------------------------------------------- per frame

  show(o: Shown): void {
    const prev = this.last;
    this.last = o;
    if (!this.core) return;
    if (this.depth !== 'galaxy') {
      if (prev?.tick !== o.tick || prev.timeline !== o.timeline || prev.planet !== o.planet) this.stir();
      return;
    }
    const t = o.timeline;
    this.core.sync(t, o.overlay);
    const key = `${t.id}|${o.tick}|${o.overlay}|${t.rev}`;
    if (key !== this.paintKey) {
      this.paintKey = key;
      const at = new Set<number>();
      if (o.overlay !== 'faith') for (const w of o.state.wars) for (const a of w.sa) for (const b of w.sb) at.add(a * 4096 + b).add(b * 4096 + a);
      this.core.paint(o.state, o.overlay, (a, b) => at.has(a * 4096 + b));
      this.paintStars(o);
      this.paintWorks(o.state);
      this.stir();
    }
    if (!prev || prev.star !== o.star || prev.civ !== o.civ || prev.faith !== o.faith) {
      this.paintStars(o);
      this.stir();
    }
    // Towns and routes change slowly, so while time runs a few looks a second are plenty.
    const alive = `${t.id}|${o.tick}`;
    if (alive !== this.lifeKey && (!o.playing || this.time - this.lifeTime > 0.3)) {
      this.lifeKey = alive;
      this.lifeTime = this.time;
      this.life!.update(o.state);
      this.stir();
    }
    const az = this.controls.getAzimuthalAngle();
    if (!prev || prev.timeline !== o.timeline || prev.overlay !== o.overlay || prev.nameOf !== o.nameOf || (o.tick !== this.nameTick && (!o.playing || this.time - this.nameTime > 0.22)) || Math.abs(az - this.nameAz) > 0.35) {
      this.nameTick = o.tick;
      this.nameTime = this.time;
      this.nameAz = az;
      this.placeNames(o, !prev || prev.timeline !== o.timeline || Math.abs(o.tick - prev.tick) > 60);
      this.stir();
    }
  }

  private paintStars(o: Shown): void {
    const g = (this.stars!.geometry as THREE.InstancedBufferGeometry).attributes;
    const at = g.aAt as THREE.InstancedBufferAttribute;
    const look = g.aLook as THREE.InstancedBufferAttribute;
    const tint = g.aTint as THREE.InstancedBufferAttribute;
    const st = this.world!.galaxy.stars;
    const caps = new Set(o.state.live.map((c) => o.state.civs[c]!.capital));
    st.forEach((s, i) => {
      at.setXY(i, s.x, s.z);
      const own = o.state.owner[i]!;
      const dark = own >= 0 && o.state.civs[own]!.origin === 'blight';
      if (own < 0 || dark) look.setXYZW(i, 0, dark ? 0.5 : 0.95, 1.6, 0);
      else if (caps.has(i)) look.setXYZW(i, 2, 2.5, 5.5, 1);
      else look.setXYZW(i, 1, 0.8, 1.3, 0);
      tint.setXYZ(i, ...rgb(dark ? '#4a5bb0' : STAR_TINT[s.cls]!));
    });
    const i = st.length;
    if (o.star >= 0) {
      at.setXY(i, st[o.star]!.x, st[o.star]!.z);
      look.setXYZW(i, 3, 4.2, 13, 2);
    } else look.setXYZW(i, 3, 0, 0, 0);
    at.needsUpdate = look.needsUpdate = tint.needsUpdate = true;
  }

  private paintWorks(s: State): void {
    const done = s.works.filter((w) => w.done >= 0);
    const key = done.map((w) => `${w.type}${w.sys}${w.to}`).join();
    if (key === this.worksKey) return;
    this.worksKey = key;
    for (const c of [...this.works.children]) {
      this.works.remove(c);
      if (c instanceof Line2) {
        c.geometry.dispose();
        c.material.dispose();
      }
    }
    const st = this.world!.galaxy.stars;
    for (const w of done) {
      const m = new THREE.Mesh(workShape(w.type), WORK_MAT);
      m.position.set(st[w.sys]!.x, 0, st[w.sys]!.z);
      this.works.add(m);
      if (w.type === 'gate' && w.to >= 0) {
        const a = st[w.sys]!;
        const b = st[w.to]!;
        const pts: number[] = [];
        const high = Math.hypot(a.x - b.x, a.z - b.z) * 0.24;
        for (let i = 0; i <= 28; i++) {
          const u = i / 28;
          pts.push(a.x + (b.x - a.x) * u, 2.2 + Math.sin(u * Math.PI) * high, a.z + (b.z - a.z) * u);
        }
        const g = new LineGeometry();
        g.setPositions(pts);
        const l = new Line2(g, new LineMaterial({ color: new THREE.Color(PAPER).getHex(), linewidth: 1.6, transparent: true, opacity: 0.85, dashed: true, dashSize: 1.6, gapSize: 1.1 }));
        l.computeLineDistances();
        l.material.resolution.set(this.w, this.h);
        this.works.add(l);
      }
    }
  }

  /** Print each civilization's name along the longest axis of its largest piece of land. */
  private placeNames(o: Shown, jump: boolean): void {
    const s = o.state;
    const g = this.world!.galaxy;
    const az = this.controls.getAzimuthalAngle();
    const used = new Set<number>();
    const blocks: { id: number; own: number[]; name: string; light: boolean }[] = [];
    const group = o.overlay === 'faith' ? s.faith : s.owner;
    const ids = o.overlay === 'faith' ? s.faiths.map((f) => f.id) : [...s.live, ...(s.blight ? [s.blight.id] : [])];
    const seen = new Uint8Array(g.stars.length);
    for (const id of ids) {
      let best: number[] = [];
      for (let i = 0; i < g.stars.length; i++) {
        if (seen[i] || group[i] !== id) continue;
        const q = [i];
        seen[i] = 1;
        for (let k = 0; k < q.length; k++)
          for (const j of g.lanes[q[k]!]!)
            if (!seen[j] && group[j] === id) {
              seen[j] = 1;
              q.push(j);
            }
        if (q.length > best.length) best = q;
      }
      if (best.length) blocks.push({ id, own: best, name: o.overlay === 'faith' ? s.faiths[id]!.name : o.nameOf(id), light: o.overlay !== 'faith' && s.civs[id]!.origin === 'blight' });
    }
    for (const { id, own, name, light } of blocks) {
      const text = name.toLocaleUpperCase('en');
      // Try the roomiest spots at a range of slants, and keep whichever lets the name stand tallest.
      const mine = (x: number, z: number) => {
        const i = this.cells.at(x, z);
        return i >= 0 && group[i] === id;
      };
      const roomy = own
        .map((i) => {
          let d = 60;
          for (let j = 0; j < g.stars.length; j++) if (group[j] !== id) d = Math.min(d, Math.hypot(g.stars[j]!.x - g.stars[i]!.x, g.stars[j]!.z - g.stars[i]!.z));
          return { i, d };
        })
        .sort((a, b) => b.d - a.d)
        .slice(0, 10);
      let x = g.stars[own[0]!]!.x;
      let z = g.stars[own[0]!]!.z;
      let ang = az;
      let long = this.cells.reach * 1.7;
      let h = 0;
      const run = (cx: number, cz: number, ux: number, uz: number) => {
        let d = 0;
        while (d < 110 && mine(cx + ux * (d + 1.5), cz + uz * (d + 1.5))) d += 1.5;
        return d;
      };
      for (const { i } of roomy)
        for (let a = -5; a <= 5; a++) {
          const slant = az + a * 0.19;
          const ux = Math.cos(slant);
          const uz = -Math.sin(slant);
          let sx = g.stars[i]!.x;
          let sz = g.stars[i]!.z;
          const f0 = run(sx, sz, ux, uz);
          const b0 = run(sx, sz, -ux, -uz);
          sx += (ux * (f0 - b0)) / 2;
          sz += (uz * (f0 - b0)) / 2;
          const len = f0 + b0;
          // Clearance above and below, measured near both ends and in the middle.
          let tall = 40;
          for (const u of [-0.36, 0, 0.36]) {
            const qx = sx + ux * len * u;
            const qz = sz + uz * len * u;
            if (mine(qx, qz)) tall = Math.min(tall, run(qx, qz, uz, -ux), run(qx, qz, -uz, ux));
            else tall = 0;
          }
          const v = Math.min(tall * 1.45, (len * 0.9) / (0.6 * text.length), 13) * (1 - Math.abs(a) * 0.022);
          if (v > h) {
            h = v;
            x = sx;
            z = sz;
            ang = slant;
            long = len * 0.9;
          }
        }
      h = Math.max(h, 1.7);
      let l = this.names.get(id);
      const fresh = !l;
      if (!l) {
        l = new Letters(this.renderer.capabilities.getMaxAnisotropy());
        this.names.set(id, l);
        this.scene.add(l.mesh);
      }
      l.write(text, long / h, light);
      l.want = { x, z, h, angle: ang, alpha: o.civ >= 0 && o.overlay !== 'faith' && o.civ !== id ? 0.35 : 1 };
      if (fresh || jump) l.jump();
      used.add(id);
    }
    for (const [id, l] of this.names)
      if (!used.has(id)) {
        l.want.alpha = 0;
        if (l.alpha < 0.02) {
          this.scene.remove(l.mesh);
          l.dispose();
          this.names.delete(id);
        }
      }
  }

  // ---------------------------------------------------------------- the thread of causes

  setThread(ids: number[], text: { year: string; title: string }[]): void {
    this.threadIds = ids;
    this.threadText = text;
    this.threadKey = '';
    this.stir(900);
  }

  private pointOf(e: Ev, s: Shown): THREE.Vector3 {
    let sys = e.sys;
    if (sys < 0 && e.civs[0] !== undefined) sys = s.timeline.now.civs[e.civs[0]]!.capital;
    const st = this.world!.galaxy.stars[Math.max(0, sys)]!;
    return new THREE.Vector3(st.x, (e.t - s.tick) * this.scale, st.z);
  }

  private updateThread(): void {
    const s = this.last;
    const on = this.threadIds.length > 0 && !!s;
    const key = on ? `${s!.timeline.id}|${s!.tick}|${this.scale.toFixed(4)}|${this.threadIds.join()}` : '';
    if (key !== this.threadKey) {
      this.threadKey = key;
      if (this.threadLine) {
        this.scene.remove(this.threadLine);
        this.threadLine.geometry.dispose();
        this.threadLine.material.dispose();
        this.threadLine = null;
      }
      if (on && this.threadIds.length > 1) {
        const pts: number[] = [];
        const p = this.threadIds.map((i) => this.pointOf(s!.timeline.log[i]!, s!));
        for (let i = 0; i + 1 < p.length; i++) {
          const a = p[i]!;
          const b = p[i + 1]!;
          const rise = Math.max(2, (b.y - a.y) * 0.55);
          for (let k = 0; k < 20; k++) {
            const u = k / 20;
            const v = 1 - u;
            const w0 = v * v * v;
            const w1 = 3 * v * v * u;
            const w2 = 3 * v * u * u;
            const w3 = u * u * u;
            pts.push(a.x * (w0 + w1) + b.x * (w2 + w3), a.y * w0 + (a.y + rise) * w1 + (b.y - rise) * w2 + b.y * w3, a.z * (w0 + w1) + b.z * (w2 + w3));
          }
        }
        const end = p[p.length - 1]!;
        pts.push(end.x, end.y, end.z);
        const g = new LineGeometry();
        g.setPositions(pts);
        this.threadLine = new Line2(g, new LineMaterial({ color: new THREE.Color(SIGNAL).getHex(), linewidth: 3.2, depthTest: false, transparent: true }));
        this.threadLine.material.resolution.set(this.w, this.h);
        this.threadLine.renderOrder = 20;
        this.threadLine.frustumCulled = false;
        this.scene.add(this.threadLine);
      }
    }
    const boxes: { x: number; y: number }[] = [];
    const need = on ? this.threadIds.length : 0;
    while (this.nodeLabels.length < need) {
      const d = document.createElement('div');
      d.className = 'node';
      d.innerHTML = '<i></i><span><b></b><em></em></span>';
      this.layer.appendChild(d);
      this.nodeLabels.push(d);
    }
    // The last event matters most, so it claims its space first.
    for (let i = this.nodeLabels.length - 1; i >= 0; i--) {
      const d = this.nodeLabels[i]!;
      if (i >= need) {
        d.style.display = 'none';
        continue;
      }
      const p = this.project(this.pointOf(s!.timeline.log[this.threadIds[i]!]!, s!));
      if (!p) {
        d.style.display = 'none';
        continue;
      }
      d.style.display = '';
      d.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
      // On a phone the list below says it all; the picture only needs the thread.
      const free = this.w > 600 && boxes.every((q) => Math.abs(q.y - p.y) > 46 || Math.abs(q.x - p.x) > 262) && this.threadText.length === need;
      const left = p.x > this.w - this.insets.right - 250;
      d.classList.toggle('left', left);
      d.classList.toggle('bare', !free);
      d.classList.toggle('last', i === need - 1);
      if (free) boxes.push(p);
      const t = this.threadText[i];
      const b = d.querySelector('b')!;
      const m = d.querySelector('em')!;
      if (t && b.textContent !== t.year) b.textContent = t.year;
      if (t && m.textContent !== t.title) m.textContent = t.title;
    }
  }

  // ---------------------------------------------------------------- camera

  private project(v: THREE.Vector3): { x: number; y: number } | null {
    const p = v.clone().project(this.camera);
    if (p.z > 1) return null;
    return { x: (p.x * 0.5 + 0.5) * this.w, y: (-p.y * 0.5 + 0.5) * this.h };
  }

  private free(): { w: number; h: number } {
    return { w: Math.max(120, this.w - this.insets.left - this.insets.right), h: Math.max(120, this.h - this.insets.top - this.insets.bottom) };
  }

  setInsets(i: Insets): void {
    this.insets = i;
    this.lens();
  }

  /** Shift the lens so that the middle of the picture is the middle of the uncovered part of the screen. */
  private lens(): void {
    const { left, right, top, bottom } = this.insets;
    this.camera.aspect = this.w / this.h;
    this.camera.setViewOffset(this.w, this.h, (right - left) / 2, (bottom - top) / 2, this.w, this.h);
    this.camera.updateProjectionMatrix();
    this.stir();
  }

  resize(): void {
    this.w = this.host.clientWidth || 1;
    this.h = this.host.clientHeight || 1;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(this.w, this.h);
    this.threadLine?.material.resolution.set(this.w, this.h);
    for (const c of this.works.children) if (c instanceof Line2) c.material.resolution.set(this.w, this.h);
    this.lens();
  }

  private distFor(width: number, height: number): number {
    const f = this.free();
    const k = 2 * Math.tan((FOV * Math.PI) / 360);
    return Math.max((height * this.h) / f.h / k, (width * this.h) / f.w / k);
  }

  private get fall(): number {
    return this.last ? this.last.tick * this.scale : 0;
  }

  /** Beyond this the galaxy is only one of many. */
  private get outer(): number {
    return Math.max(this.pose('map').dist, this.pose('core').dist) * 1.4;
  }

  private pose(v: ViewName): Pose {
    const az = this.controls.getAzimuthalAngle();
    // The body hangs towards the viewer, so the middle of the picture is a little nearer than the middle of the map.
    if (v === 'map') return { x: Math.sin(az) * 9, y: 0, z: Math.cos(az) * 9, polar: 0.5, az, dist: this.distFor(236, 226) };
    const d = this.fall;
    return { x: 0, y: -d * 0.46, z: 0, polar: 1.25, az, dist: Math.max(this.distFor(256, d + 84), 240) };
  }

  preset(v: ViewName, ms = 1500): void {
    this.view = v;
    if (this.depth !== 'galaxy') {
      this.toGalaxy(() => this.preset(v, ms));
      return;
    }
    // On the map a drag moves the paper; around the body it turns it.
    this.controls.mouseButtons = v === 'map' ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE } : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.controls.touches = v === 'map' ? { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE } : { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.go(this.pose(v), ms);
  }

  /** Bring a star to the middle without losing the surroundings. */
  look(star: number, dist = 150, ms = 1300): void {
    if (this.depth !== 'galaxy') return;
    const s = this.world!.galaxy.stars[star]!;
    const p = this.now();
    this.go({ x: s.x * 0.82, y: this.view === 'map' ? 0 : p.y, z: s.z * 0.82, polar: this.view === 'map' ? 0.62 : p.polar, az: p.az, dist: this.view === 'map' ? Math.min(this.distFor(dist, dist * 0.8), this.distFor(236, 226)) : p.dist }, ms);
  }

  /** Stand back far enough to see a whole chain of events. */
  frameThread(ms = 1600): void {
    const s = this.last;
    if (!s || !this.threadIds.length) return;
    if (this.depth !== 'galaxy') this.arrive('galaxy');
    const p = this.threadIds.map((i) => this.pointOf(s.timeline.log[i]!, s));
    const box = new THREE.Box3().setFromPoints(p);
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    // Look across the longest run of the thread, not along it.
    let az = this.controls.getAzimuthalAngle();
    if (Math.hypot(size.x, size.z) > 20) {
      const a = p[0]!;
      const b = p[p.length - 1]!;
      const side = Math.atan2(-(b.z - a.z), b.x - a.x);
      const opt = [side, side + Math.PI].map((q) => q - Math.round((q - az) / (Math.PI * 2)) * Math.PI * 2);
      az = Math.abs(opt[0]! - az) < Math.abs(opt[1]! - az) ? opt[0]! : opt[1]!;
    }
    this.view = 'core';
    this.preset('core', 0);
    this.fly = null;
    this.go({ x: c.x * 0.8, y: c.y, z: c.z * 0.8, polar: 1.2, az, dist: Math.max(190, this.distFor(Math.hypot(size.x, size.z) + 105, size.y + 64)) }, ms);
  }

  private now(): Pose {
    const t = this.controls.target;
    return { x: t.x, y: t.y, z: t.z, polar: this.controls.getPolarAngle(), az: this.controls.getAzimuthalAngle(), dist: this.camera.position.distanceTo(t) };
  }

  private set(p: Pose): void {
    this.controls.target.set(p.x, p.y, p.z);
    const s = Math.sin(p.polar) * p.dist;
    this.camera.position.set(p.x + Math.sin(p.az) * s, p.y + Math.cos(p.polar) * p.dist, p.z + Math.cos(p.az) * s);
    this.camera.lookAt(this.controls.target);
  }

  private go(to: Pose, ms: number): void {
    const from = this.now();
    to.az = to.az - Math.round((to.az - from.az) / (Math.PI * 2)) * Math.PI * 2;
    if (this.still || ms <= 0) {
      this.fly = null;
      this.set(to);
      this.controls.update();
      this.stir();
      return;
    }
    this.fly = { t: 0, ms, from, to };
    this.stir(ms + 200);
  }

  /** The opening: circle the body while it grows. `k` runs from 0 to 1. */
  overture(k: number): void {
    if (this.depth !== 'galaxy') this.arrive('galaxy');
    const e = k * k * (3 - 2 * k);
    const d = Math.max(20, this.fall);
    this.view = 'core';
    this.set({ x: 0, y: -d * 0.42, z: 0, polar: 1.36 - 0.12 * e, az: -0.9 + 1.5 * e, dist: Math.max(this.distFor(262, d + 90), 240) });
    this.stir();
  }

  // ---------------------------------------------------------------- pointing

  private listen(): void {
    const el = this.renderer.domElement;
    let down: { x: number; y: number; t: number } | null = null;
    el.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
    el.addEventListener('pointerup', (e) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 600 && e.button === 0) this.click(e.clientX, e.clientY);
      down = null;
    });
    let queued = false;
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || e.buttons || queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        this.point(e.clientX, e.clientY);
      });
    });
    el.addEventListener('pointerleave', () => this.hooks.hover(null));
    const zoomed = () => (this.zoomed = performance.now());
    el.addEventListener('wheel', zoomed, { passive: true });
    el.addEventListener('touchmove', (e) => e.touches.length > 1 && zoomed(), { passive: true });
    el.addEventListener('dblclick', (e) => {
      if (this.depth === 'galaxy') {
        const p = this.at(e.clientX, e.clientY);
        if (p && this.last && p.tick >= this.last.tick - 2) this.enterSystem(p.star);
      } else if (this.depth === 'universe') {
        const k = this.uni!.pick(this.ray(e.clientX, e.clientY));
        if (k >= 0) this.enterGalaxy(k);
      }
    });
  }

  private ray(cx: number, cy: number): THREE.Ray {
    const r = this.renderer.domElement.getBoundingClientRect();
    const c = new THREE.Raycaster();
    c.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
    return c.ray;
  }

  private click(x: number, y: number): void {
    if (this.hop) return;
    if (this.depth === 'system') this.hooks.planet(this.sys!.pick(this.ray(x, y), this.px));
    else if (this.depth === 'universe') {
      const k = this.uni!.pick(this.ray(x, y));
      if (k >= 0) this.enterGalaxy(k);
    } else this.hooks.pick(this.at(x, y));
  }

  private point(x: number, y: number): void {
    if (this.depth === 'galaxy') {
      this.hooks.hover(this.at(x, y));
      return;
    }
    const hit = this.depth === 'system' ? this.sys!.pick(this.ray(x, y), this.px) : this.uni!.pick(this.ray(x, y));
    this.host.style.cursor = hit >= 0 ? 'pointer' : '';
  }

  // ---------------------------------------------------------------- from one layer to the next

  /** How much of what we look at one pixel covers. */
  private get px(): number {
    return (2 * Math.tan((FOV * Math.PI) / 360) * this.camera.position.distanceTo(this.controls.target)) / this.h;
  }

  /** One jump at a time. The latest wish is granted when the current one is over. */
  private later(what: () => void): boolean {
    if (!this.hop) return false;
    this.next = what;
    return true;
  }

  /** Fade out, change the scene, fade in. */
  private jump(swap: () => void): void {
    this.hooks.hover(null);
    if (this.still) {
      swap();
      this.stir(600);
      return;
    }
    this.hop = { t: 0, half: false, swap };
    this.stir(1400);
  }

  /** Set the controls up for a layer. */
  private arrive(d: Depth, star = -1): void {
    this.depth = d;
    this.fly = null;
    this.planet = -1;
    const c = this.controls;
    c.zoomToCursor = true;
    const turn = { mouseButtons: { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }, touches: { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN } };
    if (d === 'galaxy') {
      Object.assign(c, { minDistance: 20, maxDistance: this.outer * 1.5, maxPolarAngle: 1.52 });
      if (this.view === 'map') Object.assign(c, { mouseButtons: { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }, touches: { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE } });
      else Object.assign(c, turn);
    } else if (d === 'system') Object.assign(c, { minDistance: 5, maxDistance: this.sys!.extent * 9, maxPolarAngle: 2.9 }, turn);
    else Object.assign(c, { minDistance: 150, maxDistance: 5200, maxPolarAngle: 2.6 }, turn);
    this.camera.near = d === 'universe' ? 8 : d === 'system' ? 0.4 : 1;
    this.camera.far = 9000;
    this.camera.updateProjectionMatrix();
    for (const l of [this.poleLabels, this.starLabels, this.nodeLabels, this.tagLabels]) for (const x of l) x.style.display = 'none';
    this.host.style.cursor = '';
    this.sysKey = this.uniKey = '';
    this.hooks.depth(d, star);
  }

  private systemHome(): Pose {
    const e = this.sys!.extent;
    return { x: 0, y: 0, z: 0, polar: 0.98, az: this.controls.getAzimuthalAngle(), dist: this.distFor(e * 2, e * 1.3) };
  }

  /** Down to a single star and the worlds around it. */
  enterSystem(star: number, planet = -1): void {
    if (!this.world || this.later(() => this.enterSystem(star, planet))) return;
    if (this.depth === 'system' && this.sys?.index === star) {
      if (planet >= 0) this.hooks.planet(planet);
      return;
    }
    if (this.depth === 'universe') return;
    const s = this.world.galaxy.stars[star]!;
    if (this.depth === 'galaxy') this.go({ ...this.now(), x: s.x, y: 0, z: s.z, dist: 21 }, 520);
    this.jump(() => {
      this.sys ??= new SystemScene(this.sky());
      this.sys.load(this.world!, star);
      this.arrive('system', star);
      const home = this.systemHome();
      if (this.last) this.sys.update(this.last.timeline.stateAt(this.last.tick), this.last.tick);
      this.set({ ...home, dist: home.dist * 2.1, polar: 0.7, az: home.az - 0.5 });
      this.go(home, 1500);
      if (planet >= 0) this.hooks.planet(planet);
    });
  }

  /** Close in on one world, or stand back again with -1. */
  focusPlanet(k: number): void {
    if (this.depth !== 'system' || !this.sys || k === this.planet) return;
    this.planet = k;
    const c = this.controls;
    c.zoomToCursor = k < 0;
    c.minDistance = k < 0 ? 12 : this.sys.bodies[k]?.planet.type === 'belt' ? 8 : (this.sys.bodies[k]?.r ?? 4) * 1.55;
    if (k < 0) {
      this.go(this.systemHome(), 1100);
      return;
    }
    const b = this.sys.bodies[k];
    if (!b) return;
    const p = this.sys.place(k, new THREE.Vector3());
    this.followed.copy(p);
    const belt = b.planet.type === 'belt';
    // Stand where day and night are both in sight.
    const sun = Math.atan2(-p.x, -p.z);
    this.go({ x: p.x, y: 0, z: p.z, polar: belt ? 1.2 : 1.18, az: sun + 1.12, dist: belt ? 34 : this.distFor(b.r * 5.4, b.r * 3.9) }, 1500);
  }

  /** Straight back to the galaxy, whatever was going on. */
  home(): void {
    this.hop = this.next = null;
    this.veil.style.opacity = '0';
    if (this.depth !== 'galaxy') this.arrive('galaxy');
  }

  private toGalaxy(then: () => void): void {
    if (this.later(() => (this.depth === 'galaxy' ? then() : this.toGalaxy(then)))) return;
    const from = this.depth;
    const star = this.sys?.index ?? 0;
    const p = this.now();
    this.go({ ...p, dist: from === 'system' ? p.dist * 1.8 : p.dist * 0.55 }, 420);
    this.jump(() => {
      this.arrive('galaxy');
      if (from === 'system' && this.world) {
        const s = this.world.galaxy.stars[star]!;
        this.set({ x: s.x, y: 0, z: s.z, polar: 0.45, az: this.controls.getAzimuthalAngle(), dist: 34 });
      }
      then();
    });
  }

  /** Out of the system, back to the star it belongs to. */
  leaveSystem(): void {
    if (this.later(() => this.leaveSystem()) || this.depth !== 'system') return;
    const star = this.sys!.index;
    this.toGalaxy(() => {
      const s = this.world!.galaxy.stars[star]!;
      this.go({ x: s.x, y: 0, z: s.z, polar: 0.62, az: this.controls.getAzimuthalAngle(), dist: this.distFor(120, 96) }, 1200);
    });
  }

  /** Far enough out to see the other galaxies. */
  toUniverse(): void {
    if (this.later(() => this.toUniverse()) || this.depth === 'universe' || !this.last) return;
    const p = this.now();
    if (this.depth === 'galaxy') this.go({ ...p, dist: p.dist * 1.7 }, 480);
    this.jump(() => {
      const o = this.last!;
      if (this.uni?.cosmos !== o.cosmos) {
        this.uni?.dispose();
        this.uni = new UniverseScene(o.cosmos);
      }
      this.arrive('universe');
      const b = this.uni.berths[memberOf(this.world!.settings.seed)]!;
      this.set({ x: b.x, y: b.y, z: b.z, polar: 0.9, az: this.controls.getAzimuthalAngle(), dist: 420 });
      this.go({ x: 0, y: -20, z: 70, polar: 0.72, az: this.controls.getAzimuthalAngle() + 0.35, dist: this.distFor(1660, 1330) }, 2000);
    });
  }

  enterGalaxy(k: number): void {
    if (this.later(() => this.enterGalaxy(k)) || this.depth !== 'universe') return;
    const b = this.uni!.berths[k]!;
    this.go({ ...this.now(), x: b.x, y: b.y, z: b.z, dist: 260 }, 620);
    this.jump(() => {
      this.arrive('galaxy');
      this.hooks.galaxy(k);
      const home = this.pose(this.view);
      this.set({ ...home, dist: home.dist * 1.7, az: home.az - 0.4 });
      this.go({ ...home, az: home.az }, 1500);
    });
  }

  /** Distant stars, for scenes that have no chart behind them. */
  private sky(): THREE.Object3D {
    const old = this.fixed.children.find((x) => x instanceof THREE.Points) as THREE.Points | undefined;
    return old ? new THREE.Points(old.geometry, old.material) : new THREE.Group();
  }

  /** What is under the pointer: a star on the map, or a star at some moment in the past on the body. */
  private at(cx: number, cy: number): Pick | null {
    const o = this.last;
    if (!o) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(v, this.camera);
    const { origin, direction } = ray.ray;
    if (direction.y > -0.001) return null;
    const t0 = -origin.y / direction.y;
    const bottom = (-this.depth - origin.y) / direction.y;
    const p = new THREE.Vector3();
    ray.ray.at(t0, p);
    const top = this.cells.at(p.x, p.z);
    if (top >= 0) return { star: top, tick: o.tick, x: cx - r.left, y: cy - r.top };
    const runs = o.overlay === 'faith' ? o.timeline.faiths : o.timeline.owners;
    const step = 1.1;
    for (let t = t0; t < bottom; t += step) {
      ray.ray.at(t, p);
      if (p.x * p.x + p.z * p.z > 118 * 118) continue;
      const i = this.cells.at(p.x, p.z);
      if (i < 0) continue;
      const tick = o.tick + p.y / this.scale;
      for (let k = 0; k < runs.star.length; k++)
        if (runs.star[k] === i && runs.from[k]! <= tick && (runs.to[k]! < 0 || runs.to[k]! > tick)) return { star: i, tick: Math.max(0, Math.round(tick)), x: cx - r.left, y: cy - r.top };
    }
    return null;
  }

  // ---------------------------------------------------------------- drawing

  frame(ms: number): void {
    const o = this.last;
    if (!o || !this.core) return;
    // Worlds keep turning even while history stands still.
    if (this.depth !== 'galaxy' && (!this.still || (this.depth === 'universe' && !this.written))) this.stir(120);
    const warm = o.playing || this.fly || this.hop || this.wake > 0;
    if (!warm) return;
    if (this.hop) {
      const h = this.hop;
      h.t += ms;
      if (!h.half) {
        this.veil.style.opacity = String(Math.min(1, h.t / 380));
        if (h.t >= 420) {
          h.half = true;
          h.t = 0;
          h.swap();
        }
      } else {
        this.veil.style.opacity = String(Math.max(0, 1 - h.t / 460));
        if (h.t >= 460) {
          this.hop = null;
          const next = this.next;
          this.next = null;
          next?.();
        }
      }
    }
    this.wake = Math.max(0, this.wake - ms);
    this.time += Math.min(0.1, ms / 1000);
    if (this.fly) {
      const f = this.fly;
      f.t += ms;
      const u = Math.min(1, f.t / f.ms);
      const k = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;
      const m = (a: number, b: number) => a + (b - a) * k;
      this.set({ x: m(f.from.x, f.to.x), y: m(f.from.y, f.to.y), z: m(f.from.z, f.to.z), polar: m(f.from.polar, f.to.polar), az: m(f.from.az, f.to.az), dist: m(f.from.dist, f.to.dist) });
      if (u >= 1) this.fly = null;
    } else this.controls.update();
    this.carry();
    if (this.depth !== 'galaxy') {
      if (this.depth === 'system') this.frameSystem(o, ms);
      else this.frameUniverse(o, ms);
      this.pace(o, ms);
      return;
    }
    // Keep the paper within reach.
    const tg = this.controls.target;
    const far = Math.hypot(tg.x, tg.z);
    if (far > 115) {
      tg.x *= 115 / far;
      tg.z *= 115 / far;
    }

    // The whole of history always fits: a few centuries stand tall, millennia are pressed together.
    const head = Math.max(o.timeline.head, 1);
    const tall = 190 * (1 - 1 / (1 + head / TPY / 420));
    this.scale = tall / head;
    const u = this.core.u;
    u.uNow!.value = o.tick;
    u.uScale!.value = this.scale;
    u.uTime!.value = this.time;
    u.uPulse!.value = this.still ? 0 : 1;
    u.uFocus!.value = o.overlay === 'faith' ? o.faith : o.civ;
    const wantGhost = this.threadIds.length ? 1 : 0;
    if (Math.abs(wantGhost - this.ghost) > 0.005) {
      this.ghost += (wantGhost - this.ghost) * Math.min(1, ms / 180);
      this.stir(60);
    } else this.ghost = wantGhost;
    u.uGhost!.value = this.ghost;
    const polar = this.controls.getPolarAngle();
    u.uFade!.value = 70 + 330 * THREE.MathUtils.smoothstep(polar, 0.6, 1.15);
    (this.pings.material as THREE.ShaderMaterial).uniforms.uTime!.value = this.time;
    const px = (2 * Math.tan((FOV * Math.PI) / 360) * this.camera.position.distanceTo(tg)) / this.h;
    (this.stars!.material as THREE.ShaderMaterial).uniforms.uPx!.value = px;
    let moving = false;
    const k = this.still ? 1 : 1 - Math.exp(-ms / 160);
    for (const l of this.names.values()) moving = l.ease(k) || moving;
    if (moving) this.stir(80);
    const az = this.controls.getAzimuthalAngle();
    const flat = 1 - THREE.MathUtils.smoothstep(polar, 0.95, 1.2);
    for (const m of this.fixed.children)
      if (m.userData.spin) {
        m.rotation.y = az;
        ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = flat;
        m.visible = flat > 0.02;
      }
    this.drawPole(o, polar, az);
    this.life!.frame(this.time, px, this.camera.quaternion, Math.max(this.ghost, o.overlay === 'faith' ? 1 : 0), tg);
    // Close up, ships keep moving even while history stands still.
    if (!this.still && this.ghost < 0.5 && this.life!.moves(px)) this.stir(120);
    this.updateThread();
    this.drawStarNames(o, px);
    this.renderer.render(this.scene, this.camera);

    this.pace(o, ms);
  }

  private pace(o: Shown, ms: number): void {
    // Give up pixels, not frames.
    if (o.playing || this.fly || this.depth !== 'galaxy') {
      this.slow = ms > 30 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
      if (this.slow > 45 && this.ratio > 1) {
        this.ratio = Math.max(1, this.ratio - 0.5);
        this.slow = 0;
        this.resize();
      }
    }
  }

  /** Zooming by hand past the edge of a layer leads into the next one. */
  private carry(): void {
    if (this.hop || this.fly || performance.now() - this.zoomed > 500 || this.threadIds.length) return;
    const d = this.camera.position.distanceTo(this.controls.target);
    const t = this.controls.target;
    if (this.depth === 'galaxy') {
      if (d < 31) {
        let star = this.cells.at(t.x, t.z);
        if (star < 0) {
          let best = 400;
          this.world!.galaxy.stars.forEach((s, i) => {
            const q = (s.x - t.x) ** 2 + (s.z - t.z) ** 2;
            if (q < best) {
              best = q;
              star = i;
            }
          });
        }
        if (star >= 0) this.enterSystem(star);
      } else if (d > this.outer) this.toUniverse();
    } else if (this.depth === 'system') {
      const home = this.systemHome().dist;
      if (d > home * 1.7) this.leaveSystem();
      else if (this.planet >= 0 && d > home * 0.8) this.hooks.planet(-1);
      else if (this.planet < 0 && d < home * 0.5) {
        // Close to a world: let it catch us.
        const s = this.sys!;
        let k = -1;
        let best = Infinity;
        s.bodies.forEach((b, i) => {
          const q = Math.hypot(b.group.position.x - t.x, b.group.position.z - t.z);
          if (b.planet.type !== 'belt' && q < b.r * 1.6 + d * 0.09 && q < best) {
            best = q;
            k = i;
          }
        });
        if (k >= 0) this.hooks.planet(k);
      }
    } else if (d < 300) {
      let k = -1;
      let best = 170 * 170;
      this.uni!.berths.forEach((b, i) => {
        const q = (b.x - t.x) ** 2 + (b.y - t.y) ** 2 + (b.z - t.z) ** 2;
        if (q < best) {
          best = q;
          k = i;
        }
      });
      if (k >= 0) this.enterGalaxy(k);
    }
  }

  private frameSystem(o: Shown, ms: number): void {
    const s = this.sys!;
    const key = `${o.timeline.id}|${o.tick}`;
    if (key !== this.sysKey && this.time - this.sysAt > (o.playing ? 0.35 : 0)) {
      this.sysKey = key;
      this.sysAt = this.time;
      s.update(o.state, o.tick);
    }
    s.frame(this.still ? 0 : Math.min(0.1, ms / 1000), this.camera, this.planet, this.px);
    if (this.planet >= 0) {
      // Travel along with the world being looked at.
      const p = s.place(this.planet, new THREE.Vector3());
      const d = p.clone().sub(this.followed);
      this.followed.copy(p);
      this.controls.target.add(d);
      this.camera.position.add(d);
      if (this.fly)
        for (const q of [this.fly.from, this.fly.to]) {
          q.x += d.x;
          q.z += d.z;
        }
    }
    const list: { p: THREE.Vector3; r: number; k: number; text: Named; rank: number }[] = s.bodies.map((b, k) => {
      const belt = b.planet.type === 'belt';
      const a = this.controls.getAzimuthalAngle() + 0.5;
      return { p: belt ? new THREE.Vector3(Math.sin(a) * b.orbit, 0, Math.cos(a) * b.orbit) : b.group.position, r: belt ? 1.5 : b.r, k, text: o.worldName(s.index, k, b.level), rank: (k === this.planet ? 20 : 0) + (b.planet.main ? 8 : 0) + b.level };
    });
    if (this.planet < 0) for (const t of s.tags) list.push({ p: t.at, r: t.r, k: -1, text: { title: o.workName(t.work!), sub: '' }, rank: 6 });
    // What passes behind the world in front of us is not named across its face.
    const front = s.bodies[this.planet];
    const c = front && front.planet.type !== 'belt' ? this.project(front.group.position) : null;
    const far = front ? this.camera.position.distanceTo(front.group.position) : 0;
    const disc = front ? (front.r * 1.15 * this.h) / (2 * Math.tan((FOV * Math.PI) / 360) * far) : 0;
    this.drawTags(c ? list.filter((t) => t.k === this.planet || (this.camera.position.distanceTo(t.p) < far * 6 && !near(this.project(t.p), c, disc))) : list);
    this.renderer.render(s.scene, this.camera);
  }

  private frameUniverse(o: Shown, ms: number): void {
    const u = this.uni!;
    void ms;
    const here = memberOf(this.world!.settings.seed);
    const done = (this.written = o.cosmos.work(o.tick, o.playing ? 7 : 11));
    if (this.time - this.uniAt > (done && !o.playing ? 0 : 0.4)) {
      const key = `${o.tick}|${done}`;
      if (key !== this.uniKey || !done) {
        this.uniAt = this.time;
        this.uniKey = key;
        u.update(o.tick, here);
      }
    }
    u.frame(this.still ? 0 : this.time);
    this.drawTags(u.berths.map((b, k) => ({ p: new THREE.Vector3(b.x, b.y - 12, b.z), r: 88 * b.size, k, text: o.galaxyName(k), rank: k === here ? 99 : GALAXY_RANK - k })));
    this.renderer.render(u.scene, this.camera);
  }

  /** Name what is in sight. The most important claim their place first; the rest give way. */
  private drawTags(list: { p: THREE.Vector3; r: number; k: number; text: Named; rank: number }[]): void {
    const boxes: { x: number; y: number }[] = [];
    const tight = this.w < 600 ? { x: 74, y: 29 } : { x: 108, y: 36 };
    let used = 0;
    for (const t of list.sort((a, b) => b.rank - a.rank)) {
      const p = this.project(t.p);
      if (!p || p.x < -80 || p.x > this.w + 80 || p.y < -40 || p.y > this.h + 20) continue;
      const depth = this.camera.position.distanceTo(t.p);
      const r = (t.r * this.h) / (2 * Math.tan((FOV * Math.PI) / 360) * depth);
      const y = Math.min(p.y + r + 7, this.h - 44);
      if (boxes.some((q) => Math.abs(q.x - p.x) < tight.x && Math.abs(q.y - y) < tight.y)) continue;
      boxes.push({ x: p.x, y });
      let d = this.tagLabels[used];
      if (!d) {
        d = document.createElement('div');
        d.innerHTML = '<b></b><em></em>';
        this.layer.appendChild(d);
        this.tagLabels.push(d);
      }
      used++;
      const cls = `tag ${this.depth}${t.k < 0 ? ' work' : ''}${(this.depth === 'system' && t.k === this.planet) || t.rank === 99 ? ' on' : ''}`;
      if (d.className !== cls) d.className = cls;
      const [b, e] = [d.firstChild as HTMLElement, d.lastChild as HTMLElement];
      if (b.textContent !== t.text.title) b.textContent = t.text.title;
      if (e.textContent !== t.text.sub) e.textContent = t.text.sub;
      d.style.display = '';
      d.style.transform = `translate(${p.x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,0)`;
    }
    for (let i = used; i < this.tagLabels.length; i++) this.tagLabels[i]!.style.display = 'none';
  }

  /** A ruler standing beside the body, always on the viewer's left. */
  private drawPole(o: Shown, polar: number, az: number): void {
    const show = THREE.MathUtils.smoothstep(polar, 0.85, 1.1);
    const mat = this.pole.material as THREE.LineBasicMaterial;
    mat.opacity = show * 0.7;
    this.pole.visible = show > 0.01;
    let used = 0;
    if (show > 0.01) {
      const rx = Math.cos(az);
      const rz = -Math.sin(az);
      const R = -121;
      const years = o.tick / TPY;
      const step = years > 2400 ? 500 : years > 900 ? 200 : years > 320 ? 100 : years > 120 ? 50 : 20;
      const pts: number[] = [];
      const add = (r0: number, y0: number, r1: number, y1: number) => pts.push(rx * r0, y0, rz * r0, rx * r1, y1, rz * r1);
      add(R, 0, R, -o.tick * this.scale);
      for (let y = Math.ceil((YEAR0 - 0.001) / step) * step; y <= YEAR0 + years; y += step) {
        const h = ((y - YEAR0) * TPY - o.tick) * this.scale;
        add(R, h, R + 4, h);
        const p = this.project(new THREE.Vector3(rx * (R - 1.5), h, rz * (R - 1.5)));
        if (!p) continue;
        let d = this.poleLabels[used];
        if (!d) {
          d = document.createElement('div');
          d.className = 'tick';
          this.layer.appendChild(d);
          this.poleLabels.push(d);
        }
        used++;
        if (d.textContent !== String(y)) d.textContent = String(y);
        d.style.display = '';
        d.style.opacity = String(show * (p.y > this.h - this.insets.bottom + 6 ? 0 : 1));
        d.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-100%,-50%)`;
      }
      const g = this.pole.geometry;
      const old = g.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (old && old.count === pts.length / 3) {
        (old.array as Float32Array).set(pts);
        old.needsUpdate = true;
      } else {
        g.dispose();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      }
    }
    for (let i = used; i < this.poleLabels.length; i++) this.poleLabels[i]!.style.display = 'none';
  }

  /** Names of stars appear as you come closer: capitals first, then everybody. */
  private drawStarNames(o: Shown, px: number): void {
    let used = 0;
    const st = this.world!.galaxy.stars;
    const level = this.ghost > 0.5 || o.overlay === 'faith' ? 0 : px < 0.125 ? 2 : px < 0.2 ? 1 : 0;
    const polar = this.controls.getPolarAngle();
    const az = this.controls.getAzimuthalAngle();
    const put = (i: number, cap: boolean) => {
      const s = st[i]!;
      // Below the town, on the viewer's side.
      const p = this.project(new THREE.Vector3(s.x + Math.sin(az) * 3.1, 0.1, s.z + Math.cos(az) * 3.1));
      if (!p || p.x < -40 || p.x > this.w + 40 || p.y < 0 || p.y > this.h) return;
      let d = this.starLabels[used];
      if (!d) {
        d = document.createElement('div');
        this.layer.appendChild(d);
        this.starLabels.push(d);
      }
      used++;
      const own = o.state.owner[i]!;
      const cls = `star${cap ? ' cap' : ''}${own < 0 || o.state.civs[own]!.origin === 'blight' ? ' free' : ''}`;
      if (d.className !== cls) d.className = cls;
      const text = o.state.name[i] || s.code;
      if (d.textContent !== text) d.textContent = text;
      d.style.display = '';
      d.style.transform = `translate(${p.x.toFixed(1)}px,${(p.y - 4).toFixed(1)}px) translate(-50%,0)`;
    };
    if (polar < 1.15 && level) {
      const caps = new Set(o.state.live.map((c) => o.state.civs[c]!.capital));
      for (const i of caps) put(i, true);
      if (level > 1) for (let i = 0; i < st.length; i++) if (!caps.has(i)) put(i, false);
    } else if (o.star >= 0 && this.ghost < 0.5) put(o.star, false);
    for (let i = used; i < this.starLabels.length; i++) this.starLabels[i]!.style.display = 'none';
  }

  dispose(): void {
    this.controls.dispose();
    this.renderer.dispose();
  }
}

interface Pose {
  x: number;
  y: number;
  z: number;
  polar: number;
  az: number;
  dist: number;
}

const WORK_MAT = new THREE.MeshLambertMaterial({ color: '#f4f6ff', flatShading: true });
const shapes = new Map<WorkType, THREE.BufferGeometry>();
/** Small paper models of the great works, standing on their star. */
const workShape = (type: WorkType): THREE.BufferGeometry => {
  let g = shapes.get(type);
  if (g) return g;
  const parts: THREE.BufferGeometry[] = [];
  const put = (x: THREE.BufferGeometry, ...m: ((q: THREE.BufferGeometry) => void)[]) => {
    const y = x.index ? x.toNonIndexed() : x;
    m.forEach((f) => f(y));
    parts.push(y);
  };
  if (type === 'dyson')
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      put(new THREE.BoxGeometry(1.5, 1.9, 0.18), (q) => q.rotateX(0.5), (q) => q.translate(0, 2.6, 2.5), (q) => q.rotateY(a));
    }
  else if (type === 'gate') put(new THREE.TorusGeometry(2.1, 0.36, 5, 16), (q) => q.translate(0, 2.6, 0), (q) => q.rotateY(0.6));
  else if (type === 'ring') {
    put(new THREE.TorusGeometry(2.6, 0.3, 4, 26), (q) => q.scale(1, 1, 2.6), (q) => q.rotateX(Math.PI / 2 - 0.32), (q) => q.translate(0, 2.4, 0));
    put(new THREE.IcosahedronGeometry(0.7, 0), (q) => q.translate(0, 2.4, 0));
  } else if (type === 'archive') {
    put(new THREE.BoxGeometry(2.4, 0.9, 2.4), (q) => q.translate(0, 0.45, 0));
    put(new THREE.BoxGeometry(1.6, 1.3, 1.6), (q) => q.translate(0, 1.55, 0));
    put(new THREE.BoxGeometry(0.8, 3.2, 0.8), (q) => q.translate(0, 3.7, 0));
  } else {
    for (let i = 0; i < 5; i++) put(new THREE.ConeGeometry(0.75, 1.9, 4), (q) => q.translate(0, 0.95, 2.3), (q) => q.rotateY((i / 5) * Math.PI * 2));
    put(new THREE.CylinderGeometry(1.3, 1.7, 1.5, 5), (q) => q.translate(0, 0.75, 0));
  }
  const pos: number[] = [];
  const nor: number[] = [];
  for (const p of parts) {
    p.computeVertexNormals();
    pos.push(...(p.getAttribute('position').array as Float32Array));
    nor.push(...(p.getAttribute('normal').array as Float32Array));
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  shapes.set(type, g);
  return g;
};

export { CORNERS, DEEP };
