import * as THREE from 'three';
import { INKDARK, PAPER } from './palette';

export const DISPLAY = '"Anybody Variable", "Arial Narrow", sans-serif';
export const BODY = '"Alegreya Sans", "Segoe UI", sans-serif';
/** Widths the display face can take, as canvas understands them. */
export const WIDTHS: [string, number][] = [
  ['ultra-condensed', 50], ['extra-condensed', 62.5], ['condensed', 75], ['semi-condensed', 87.5], ['normal', 100], ['semi-expanded', 112.5], ['expanded', 125], ['extra-expanded', 150],
];
export const displayFont = (px: number, width: string, weight = 700): string => `${weight} ${width} ${px}px ${DISPLAY}`;

let probe: CanvasRenderingContext2D | null = null;
const cache = new Map<string, number>();
/** Width of a word set in the display face, per pixel of type size. */
export const measure = (text: string, width: string, weight = 700): number => {
  const k = `${text}|${width}|${weight}`;
  let v = cache.get(k);
  if (v === undefined) {
    probe ??= document.createElement('canvas').getContext('2d')!;
    probe.font = displayFont(100, width, weight);
    v = probe.measureText(text).width / 100;
    cache.set(k, v);
  }
  return v;
};
export const forgetMeasures = (): void => cache.clear();

/** The width of type that comes closest to filling `aspect` (length over height) without exceeding it. */
export const fitWidth = (text: string, aspect: number, weight = 700): { width: string; w: number } => {
  let best = { width: WIDTHS[0]![0], w: measure(text, WIDTHS[0]![0], weight) };
  for (const [width] of WIDTHS) {
    const w = measure(text, width, weight);
    if (w <= aspect) best = { width, w };
  }
  return best;
};

/** One name printed flat on the map, stretched to the land it covers. */
export class Letters {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas = document.createElement('canvas');
  private readonly tex: THREE.CanvasTexture;
  private set = '';
  x = 0;
  z = 0;
  h = 1;
  angle = 0;
  alpha = 0;
  want = { x: 0, z: 0, h: 1, angle: 0, alpha: 0 };
  seen = 0;

  constructor(aniso: number) {
    this.canvas.width = 1024;
    this.canvas.height = 192;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = aniso;
    const g = new THREE.PlaneGeometry(1024 / 192, 1);
    g.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
    this.mesh.renderOrder = 5;
  }

  /** `aspect`: how long the word may be, in heights. */
  write(text: string, aspect: number, light: boolean): void {
    const { width, w } = fitWidth(text, aspect);
    // Whatever the widest cut cannot fill, letterspacing does.
    const room = Math.max(0, Math.min(0.5, (aspect - w) / Math.max(1, text.length)));
    const track = Math.round(room * 20) / 20;
    const key = `${text}|${width}|${track}|${light}`;
    if (key === this.set) return;
    this.set = key;
    const c = this.canvas.getContext('2d')!;
    const { width: W, height: H } = this.canvas;
    let px = 150;
    const long = (w + track * (text.length - 1)) * px;
    if (long > W * 0.97) px *= (W * 0.97) / long;
    c.clearRect(0, 0, W, H);
    c.font = displayFont(px, width);
    c.textBaseline = 'middle';
    c.fillStyle = light ? PAPER : INKDARK;
    let x = (W - (w + track * (text.length - 1)) * px) / 2;
    for (const ch of text) {
      c.fillText(ch, x, H / 2 + px * 0.05);
      x += c.measureText(ch).width + track * px;
    }
    this.tex.needsUpdate = true;
  }

  ease(k: number): boolean {
    const w = this.want;
    this.x += (w.x - this.x) * k;
    this.z += (w.z - this.z) * k;
    this.h += (w.h - this.h) * k;
    this.alpha += (w.alpha - this.alpha) * Math.min(1, k * 1.6);
    let d = w.angle - this.angle;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    this.angle += d * k;
    this.mesh.position.set(this.x, 0.14, this.z);
    this.mesh.rotation.y = this.angle;
    // The texture is 192 high for 150 pixels of type.
    const s = this.h * 1.28;
    this.mesh.scale.set(s, 1, s);
    this.mesh.material.opacity = this.alpha * 0.92;
    this.mesh.visible = this.alpha > 0.01;
    return Math.abs(d) > 0.003 || Math.abs(w.x - this.x) + Math.abs(w.z - this.z) > 0.05 || Math.abs(w.alpha - this.alpha) > 0.01;
  }

  jump(): void {
    Object.assign(this, { x: this.want.x, z: this.want.z, h: this.want.h, angle: this.want.angle });
  }

  dispose(): void {
    this.tex.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
