import * as THREE from 'three';
import type { Runs, Timeline } from '../sim/timeline';
import type { State } from '../sim/types';
import { CORNERS, type Cells } from './cells';
import { DEEP, GROUND, INK, INKDARK, inkOf, PAPER, rgb, SIGNAL, WAR } from './palette';

export type Overlay = 'rule' | 'faith' | 'wealth' | 'unrest';

const vec = (h: string) => new THREE.Vector3(...rgb(h));

const VERT = /* glsl */ `
precision highp float;
precision highp sampler2D;
in float aCorner;   // which corner of the tile
in float aPart;     // 0 bottom of a side, 1 top of a side, 2 cap rim, 3 cap centre
in float aEnd;      // 0 at the start of the edge, 1 at its end
in vec4 aRun;       // star, from, to, owner
in vec3 aInk;
uniform sampler2D uCells;
uniform sampler2D uStars;   // x, z
uniform sampler2D uState;
uniform sampler2D uEdge;
uniform float uNow, uScale, uFocus;
uniform vec3 uLight;
out vec3 vInk;
out float vYear;
out vec2 vSpan;
out vec3 vPos;
out float vShade;
flat out float vPart;
flat out float vEdge;
flat out float vLive;
flat out vec4 vState;
flat out vec4 vMore;
flat out float vReach;
flat out float vFocus;
out float vOut;
void main() {
  int star = int(aRun.x + .5);
  float from = aRun.y;
  float to = aRun.z < 0. ? 1e7 : aRun.z;
  if (from >= uNow + .5 && from > 0.) { gl_Position = vec4(2., 2., 2., 0.); return; }
  float live = to > uNow ? 1. : 0.;
  to = min(to, uNow);
  int k = int(aCorner + .5);
  int k2 = k + 1 >= ${CORNERS} ? 0 : k + 1;
  vec4 a = texelFetch(uCells, ivec2(k, star), 0);
  vec4 b = texelFetch(uCells, ivec2(k2, star), 0);
  vec2 c = texelFetch(uStars, ivec2(star, 0), 0).xy;
  vec2 p = aEnd < .5 ? a.xy : b.xy;
  if (aPart > 2.5) p = vec2(0.);
  float t = aPart < .5 ? from : to;
  vec3 w = vec3(c.x + p.x, (t - uNow) * uScale, c.y + p.y);
  vPos = w;
  vYear = t;
  vSpan = vec2(from, to);
  vInk = aInk;
  vPart = aPart > 1.5 ? 1. : 0.;
  vOut = aPart > 2.5 ? 0. : 1.;
  vReach = a.w;
  vLive = live;
  vEdge = texelFetch(uEdge, ivec2(k, star), 0).r * 255.;
  vState = texelFetch(uState, ivec2(star, 0), 0);
  vMore = texelFetch(uState, ivec2(star, 1), 0);
  vFocus = uFocus < -.5 ? 1. : (abs(aRun.w - uFocus) < .5 ? 1. : 0.);
  vec2 d = b.xy - a.xy;
  vec2 n2 = normalize(vec2(d.y, -d.x) + 1e-6);
  if (dot(n2, a.xy) < 0.) n2 = -n2;
  vShade = dot(vec3(n2.x, 0., n2.y), uLight) * .5 + .5;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.);
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform float uNow, uScale, uTime, uGhost, uFade, uMode, uPulse;
uniform vec3 uGround, uDeep, uDark, uPaper, uSignal, uWar;
in vec3 vInk;
in float vYear;
in vec2 vSpan;
in vec3 vPos;
in float vShade;
in float vOut;
flat in float vPart, vEdge, vLive, vReach, vFocus;
flat in vec4 vState;
flat in vec4 vMore;
out vec4 outColor;

float line(float v, float at, float w) { return 1. - smoothstep(w * .5, w * 1.5, abs(v - at)); }

void main() {
  vec3 col = vInk;
  bool dark = dot(col, vec3(.3, .6, .1)) < .08;
  if (vPart > .5) {
    // ---- the map: the top face of the tile
    float rim = (1. - vOut) * vReach;
    if (vLive > .5) {
      if (uMode > 1.5) {
        // Wealth and unrest: one ramp each, borders still in the owner's ink.
        float v = uMode < 2.5 ? vState.x : vState.y;
        vec3 lo = uMode < 2.5 ? vec3(.17, .25, .56) : vec3(.62, .70, .86);
        vec3 hi = uMode < 2.5 ? vec3(1., .86, .42) : uWar;
        col = dark ? col : mix(lo, hi, clamp(v, 0., 1.));
        if (!dark && rim < 1.5 && vEdge > .5) col = vInk;
      } else if (!dark) {
        col *= .93 + .09 * vState.x;
      }
      // Foreign troops: stripes in the occupier's ink.
      if (vMore.w > .5) {
        float s = fract((vPos.x + vPos.z) * .42);
        float w = fwidth((vPos.x + vPos.z) * .42);
        col = mix(col, vMore.xyz, smoothstep(.5 - w, .5 + w, abs(s - .5) * 2.));
      }
      // Plague: a stipple.
      if (vState.z > .5) {
        vec2 g = fract(vPos.xz * .9 + vec2(floor(vPos.z * .9) * .5, 0.)) - .5;
        float r = length(g);
        col = mix(uDark, col, smoothstep(.2, .2 + fwidth(r) * 1.5, r));
      }
      if (dark) {
        float s = fract((vPos.x - vPos.z) * .3 + uTime * .06);
        col = mix(col, uWar * .55, smoothstep(.93, .97, s) * .8);
      }
      if (vEdge > .5) {
        float px = fwidth(rim);
        float band = 1. - smoothstep(1.05, 1.05 + px, rim);
        col = mix(col, col * vec3(.70, .70, .78), band * .8);
        float l = 1. - smoothstep(.16, .16 + px * 1.2, rim);
        col = mix(col, uDark, l);
        if (vEdge > 1.5) {
          float f = 1. - smoothstep(.8, .8 + px, rim);
          col = mix(col, uWar, f * (.72 + .28 * sin(uTime * 5. + vPos.x * .5) * uPulse));
        }
      }
    } else col = mix(col, uGround, .5);
    col = mix(col, mix(col, uGround, .62), 1. - vFocus);
  } else {
    // ---- history: the side of the tile
    float l = mix(.62, .98, vShade);
    col *= l;
    float px = fwidth(vYear) + 1e-4;
    float cent = abs(fract(vYear / 400. + .5) - .5) * 400.;
    col = mix(col, uDeep, (1. - smoothstep(px * .3, px * 1.3, cent)) * .2);
    float seam = min(vYear - vSpan.x, vSpan.y < uNow - .5 ? vSpan.y - vYear : 1e5);
    col = mix(col, uDark, (1. - smoothstep(px * .4, px * 1.6, seam)) * .75);
    float age = (uNow - vYear) * uScale;
    col = mix(col, uGround, (1. - exp(-age / uFade)) * .92);
    col = mix(col, mix(col, uGround, .7), 1. - vFocus);
  }
  col = mix(col, uGround, uGhost * (vPart > .5 ? .62 : .72));
  outColor = vec4(col, 1.);
}`;

/** The body of history: one prism for every stretch of time a star spent under one owner. */
export class Core {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private run: THREE.InstancedBufferAttribute;
  private ink: THREE.InstancedBufferAttribute;
  private room = 0;
  private readonly mat: THREE.ShaderMaterial;
  private readonly state: Float32Array;
  private readonly edge: Uint8Array;
  private readonly stateTex: THREE.DataTexture;
  private readonly edgeTex: THREE.DataTexture;
  private readonly n: number;
  private done = 0;
  private rev = -1;
  private shown: Runs | null = null;

  constructor(
    private readonly cells: Cells,
    stars: { x: number; z: number }[],
  ) {
    const n = (this.n = stars.length);
    const corner: number[] = [];
    const part: number[] = [];
    const end: number[] = [];
    const v = (c: number, p: number, e: number) => {
      corner.push(c);
      part.push(p);
      end.push(e);
    };
    for (let k = 0; k < CORNERS; k++) {
      v(k, 0, 0); v(k, 0, 1); v(k, 1, 1);
      v(k, 0, 0); v(k, 1, 1); v(k, 1, 0);
      v(k, 3, 0); v(k, 2, 0); v(k, 2, 1);
    }
    this.geo.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 1));
    this.geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
    this.geo.setAttribute('aEnd', new THREE.Float32BufferAttribute(end, 1));
    // three.js wants something called position to count vertices.
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(corner.length * 3), 3));
    this.run = this.ink = new THREE.InstancedBufferAttribute(new Float32Array(0), 3);
    this.grow(2048);

    const tex = (data: Float32Array, w: number, h: number) => {
      const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
      t.needsUpdate = true;
      return t;
    };
    const pos = new Float32Array(n * 4);
    stars.forEach((s, i) => pos.set([s.x, s.z, 0, 0], i * 4));
    this.state = new Float32Array(n * 2 * 4);
    this.edge = new Uint8Array(n * CORNERS);
    this.stateTex = tex(this.state, n, 2);
    this.edgeTex = new THREE.DataTexture(this.edge, CORNERS, n, THREE.RedFormat, THREE.UnsignedByteType);
    this.edgeTex.unpackAlignment = 1;
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.DoubleSide,
      uniforms: {
        uCells: { value: tex(cells.data, CORNERS, n) }, uStars: { value: tex(pos, n, 1) }, uState: { value: this.stateTex }, uEdge: { value: this.edgeTex },
        uNow: { value: 0 }, uScale: { value: 0.05 }, uFocus: { value: -1 }, uTime: { value: 0 }, uGhost: { value: 0 }, uFade: { value: 120 }, uMode: { value: 0 }, uPulse: { value: 1 },
        uLight: { value: new THREE.Vector3(-0.55, 0.2, 0.8).normalize() },
        uGround: { value: vec(GROUND) }, uDeep: { value: vec(DEEP) }, uDark: { value: vec(INKDARK) }, uPaper: { value: vec(PAPER) }, uSignal: { value: vec(SIGNAL) }, uWar: { value: vec(WAR) },
      },
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
  }

  get u(): Record<string, THREE.IUniform> {
    return this.mat.uniforms;
  }

  private grow(room: number): void {
    const run = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4);
    const ink = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3);
    if (this.room) {
      (run.array as Float32Array).set(this.run.array as Float32Array);
      (ink.array as Float32Array).set(this.ink.array as Float32Array);
    }
    this.run = run;
    this.ink = ink;
    this.room = room;
    this.geo.dispose();
    this.geo.setAttribute('aRun', run);
    this.geo.setAttribute('aInk', ink);
  }

  /** Copy newly recorded history to the graphics card. */
  sync(t: Timeline, overlay: Overlay): void {
    const runs = overlay === 'faith' ? t.faiths : t.owners;
    if (runs === this.shown && t.rev === this.rev) return;
    if (runs !== this.shown) this.done = 0;
    this.shown = runs;
    this.rev = t.rev;
    const n = runs.star.length;
    if (n > this.room) this.grow(Math.max(n, this.room * 2));
    const a = this.run.array as Float32Array;
    const c = this.ink.array as Float32Array;
    for (let i = this.done; i < n; i++) {
      const who = runs.who[i]!;
      a[i * 4] = runs.star[i]!;
      a[i * 4 + 1] = runs.from[i]!;
      a[i * 4 + 3] = who;
      c.set(rgb(overlay === 'faith' ? INK[t.now.faiths[who]!.ink]! : inkOf(t.now.civs[who])), i * 3);
    }
    // Ends may have changed on older runs.
    for (let i = 0; i < n; i++) a[i * 4 + 2] = runs.to[i]!;
    this.done = n;
    this.run.needsUpdate = true;
    this.ink.needsUpdate = true;
    this.geo.instanceCount = n;
  }

  /** What the top faces need to know about the moment being shown. */
  paint(s: State, overlay: Overlay, atWar: (a: number, b: number) => boolean): void {
    const st = this.state;
    const { data, count } = this.cells;
    const holder = (i: number) => (s.occ[i]! >= 0 ? s.occ[i]! : s.owner[i]!);
    const group = overlay === 'faith' ? s.faith : s.owner;
    for (let i = 0; i < this.n; i++) {
      st[i * 4] = Math.min(1, s.dev[i]! / 110);
      st[i * 4 + 1] = Math.min(1, Math.max(0, s.unrest[i]! - 8) / 62);
      st[i * 4 + 2] = s.sick[i]! > 0 && overlay !== 'faith' ? 1 : 0;
      const o = (this.n + i) * 4;
      const occ = overlay === 'faith' ? -1 : s.occ[i]!;
      if (occ >= 0) st.set(rgb(inkOf(s.civs[occ])), o);
      st[o + 3] = occ >= 0 ? 1 : 0;
      const a = holder(i);
      for (let k = 0; k < count[i]!; k++) {
        const j = data[(i * CORNERS + k) * 4 + 2]!;
        let v = 1;
        if (j < 0) {
          // Slivers of open space between three tiles are not a coast.
          const p = (i * CORNERS + k) * 4;
          const q = (i * CORNERS + ((k + 1) % count[i]!)) * 4;
          if (Math.hypot(data[p]! - data[q]!, data[p + 1]! - data[q + 1]!) < 1.1 && this.pinched(i, k)) v = 0;
        } else {
          v = group[j] === group[i] ? 0 : 1;
          const b = holder(j);
          if (a >= 0 && b >= 0 && a !== b && atWar(a, b)) v = 2;
        }
        this.edge[i * CORNERS + k] = v;
      }
    }
    this.stateTex.needsUpdate = true;
    this.edgeTex.needsUpdate = true;
    this.mat.uniforms.uMode!.value = overlay === 'rule' ? 0 : overlay === 'faith' ? 1 : overlay === 'wealth' ? 2 : 3;
  }

  /** Is this outer edge squeezed between two edges that face neighbours? */
  private pinched(i: number, k: number): boolean {
    const { data, count } = this.cells;
    const n = count[i]!;
    const side = (x: number) => data[(i * CORNERS + ((x + n) % n)) * 4 + 2]! >= 0;
    return side(k - 1) && side(k + 1);
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.stateTex.dispose();
    this.edgeTex.dispose();
  }
}
