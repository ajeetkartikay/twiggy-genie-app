/**
 * The ingredients, built from simple shapes. There are no 3D files to download.
 * Every model is one mesh with its colours stored in the corners, so a dish can
 * repeat an ingredient many times in a single draw call.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

type Vec = [number, number, number];
interface Part { shape: THREE.BufferGeometry; color: string; /** Second colour in soft patches, like a griddle mark. */ toast?: string; at?: Vec; turn?: Vec; size?: Vec | number; lumpy?: number }

/** Smooth pseudo noise from a position, between 0 and 1. */
const noise = (x: number, y: number, z: number, f: number) =>
  0.5 + 0.5 * Math.sin(x * f + Math.sin(z * f * 1.3) * 1.7) * Math.cos(z * f * 0.9 + Math.sin(y * f * 1.1 + x * f * 0.6) * 1.5);

/** Glues parts into one model. */
function model(...parts: Part[]): THREE.BufferGeometry {
  const pieces = parts.map(({ shape, color, toast, at = [0, 0, 0], turn = [0, 0, 0], size = 1, lumpy = 0 }) => {
    let g = shape.clone();
    const p = g.attributes.position;
    if (lumpy) {
      for (let i = 0; i < p.count; i++) {
        const k = 1 + lumpy * (noise(p.getX(i), p.getY(i), p.getZ(i), 11) - 0.5) * 2;
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
      }
      g.computeVertexNormals();
    }
    const base = new THREE.Color(color);
    const patch = new THREE.Color(toast ?? color);
    const colors = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const n = toast ? THREE.MathUtils.smoothstep(noise(p.getX(i) + 3, p.getY(i), p.getZ(i), 9), 0.45, 0.95) : 0;
      c.copy(base).lerp(patch, n).toArray(colors, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.deleteAttribute("uv");
    if (g.index) g = g.toNonIndexed();
    const scale = typeof size === "number" ? new THREE.Vector3(size, size, size) : new THREE.Vector3(...size);
    return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), scale));
  });
  return mergeGeometries(pieces)!;
}

const ball = (r: number, detail = 18) => new THREE.SphereGeometry(r, detail, Math.ceil(detail * 0.7));
const dome = (r: number) => new THREE.SphereGeometry(r, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
const disc = (r: number, h: number, sides = 28) => new THREE.CylinderGeometry(r, r, h, sides);
const box = (x: number, y: number, z: number, round = 0.03) => new RoundedBoxGeometry(x, y, z, 2, round);
const arc = (r: number, tube: number, angle = Math.PI, segments = 14) => new THREE.TorusGeometry(r, tube, 7, segments, angle);
const pill = (r: number, length: number) => new THREE.CapsuleGeometry(r, length, 3, 8);
const spun = (points: [number, number][]) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 24);
const tube = (points: Vec[], r: number, segments = 24) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), segments, r, 7);
const patty = (r: number, h: number) => spun([[0, 0], [r * 0.8, 0], [r * 0.97, h * 0.25], [r, h * 0.5], [r * 0.93, h * 0.8], [r * 0.6, h], [0, h]]);

/** A small cup of chutney or sambar. */
const cup = (fill: string) => model(
  { shape: spun([[0, 0], [0.18, 0], [0.24, 0.1], [0.26, 0.2], [0.285, 0.21], [0.29, 0.19], [0.27, 0.08], [0.2, -0.01]]), color: "#f3efe6" },
  { shape: disc(0.25, 0.02), color: fill, at: [0, 0.16, 0] },
);

const strand = (turns: number, r: number, thick: number) =>
  tube(Array.from({ length: 12 }, (_, i): Vec => {
    const a = (i / 11) * Math.PI * 2 * turns;
    return [Math.cos(a) * r * (0.6 + 0.4 * Math.sin(i * 1.7)), Math.sin(i * 2.1) * 0.05, Math.sin(a) * r];
  }), thick, 40);

const swirl = tube(Array.from({ length: 22 }, (_, i): Vec => {
  const a = i * 0.62;
  return [Math.cos(a) * (0.05 + i * 0.019), 0, Math.sin(a) * (0.05 + i * 0.019)];
}), 0.017, 90);

/** Overlapping beads along a curve, thick at the head and thin at the tail. */
const prawnBeads: Part[] = Array.from({ length: 9 }, (_, i) => {
  const a = 0.3 + (i / 8) * 4;
  return { shape: ball(0.092 - i * 0.0062, 14), color: i % 2 ? "#f7a27c" : "#ee6a35", at: [Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0], size: [1, 1, 0.92] };
});

const crabLegs: Part[] = [-1, 1].flatMap((side) => [0, 1, 2, 3].map((i): Part => ({
  shape: tube([[0, 0, 0], [side * 0.24, 0.1, (i - 1.5) * 0.06], [side * 0.42, -0.08, (i - 1.5) * 0.13]], 0.026, 8),
  color: "#cf3c17", at: [side * 0.24, 0.1, (i - 1.2) * 0.12],
})));
const crabClaws: Part[] = [-1, 1].flatMap((side): Part[] => [
  { shape: tube([[side * 0.26, 0.12, 0.16], [side * 0.46, 0.16, 0.28], [side * 0.38, 0.14, 0.44]], 0.045, 10), color: "#d94a1f" },
  { shape: ball(0.13), color: "#e8562a", at: [side * 0.34, 0.15, 0.52], size: [0.75, 0.62, 1.1] },
  { shape: new THREE.ConeGeometry(0.05, 0.2, 10), color: "#ffd9bd", at: [side * 0.38, 0.16, 0.7], turn: [Math.PI / 2, 0, side * 0.3] },
  { shape: new THREE.ConeGeometry(0.04, 0.17, 10), color: "#ffd9bd", at: [side * 0.27, 0.16, 0.68], turn: [Math.PI / 2, 0, -side * 0.45] },
]);

export const MODELS = {
  // small things, usually coloured by the dish
  grain: model({ shape: new THREE.CapsuleGeometry(0.016, 0.105, 2, 5), color: "#ffffff" }),
  crumb: model({ shape: new THREE.IcosahedronGeometry(0.035, 0), color: "#ffffff" }),
  bead: model({ shape: ball(0.05, 10), color: "#ffffff" }),
  cube: model({ shape: box(0.09, 0.09, 0.09, 0.02), color: "#ffffff" }),
  shred: model({ shape: tube([[-0.12, 0, 0], [-0.03, 0.03, 0.03], [0.05, 0, -0.02], [0.13, 0.02, 0.02]], 0.014, 10), color: "#ffffff" }),
  noodle: model({ shape: strand(1.4, 0.34, 0.021), color: "#ffffff" }),
  swirl: model({ shape: swirl, color: "#fff6e3" }),

  // greens, spices and nuts
  leaf: model(
    { shape: ball(0.075, 10), color: "#4f9a34", at: [0.05, 0, 0], size: [1, 0.16, 0.6] },
    { shape: ball(0.06, 10), color: "#3f8529", at: [-0.04, 0.01, 0.05], turn: [0, 2, 0], size: [1, 0.16, 0.6] },
    { shape: ball(0.06, 10), color: "#5fae3f", at: [-0.03, 0.01, -0.05], turn: [0, -2, 0], size: [1, 0.16, 0.6] },
  ),
  curryLeaf: model({ shape: ball(0.1, 12), color: "#2f6b22", size: [1, 0.12, 0.42] }),
  lettuce: model({ shape: ball(0.22, 16), color: "#7dbb3e", toast: "#b7da6c", size: [1, 0.28, 0.8], lumpy: 0.3 }),
  redChilli: model({ shape: tube([[-0.17, 0, 0], [-0.05, 0.03, 0.05], [0.07, 0.02, 0.04], [0.18, 0, -0.03]], 0.03), color: "#c3200f" }, { shape: pill(0.014, 0.06), color: "#4d8a34", at: [-0.2, 0, -0.01], turn: [0, 0, 1.4] }),
  greenChilli: model({ shape: tube([[-0.19, 0, 0], [-0.06, 0.04, 0.05], [0.07, 0.03, 0.04], [0.2, 0, -0.03]], 0.032), color: "#4f9a2c" }, { shape: pill(0.014, 0.07), color: "#8bbf55", at: [-0.23, 0, -0.01], turn: [0, 0, 1.4] }),
  friedOnion: model({ shape: arc(0.08, 0.017, 4.4), color: "#7a3813", turn: [Math.PI / 2, 0, 0] }),
  onionRing: model({ shape: arc(0.15, 0.022, Math.PI * 2, 26), color: "#e9c3dc", turn: [Math.PI / 2, 0, 0] }, { shape: arc(0.1, 0.02, Math.PI * 2, 22), color: "#c77fb2", turn: [Math.PI / 2, 0, 0] }),
  pepper: model({ shape: arc(0.13, 0.034, 2.2), color: "#3f9b36", toast: "#6cc04e", turn: [Math.PI / 2, 0, 0], size: [1, 1.7, 1] }),
  redPepper: model({ shape: arc(0.13, 0.034, 2.2), color: "#d6311c", toast: "#f0683a", turn: [Math.PI / 2, 0, 0], size: [1, 1.7, 1] }),
  cashew: model({ shape: arc(0.07, 0.034, 3.2), color: "#f2dcae", toast: "#d9a95b", turn: [Math.PI / 2, 0, 0] }),
  peanut: model({ shape: pill(0.042, 0.05), color: "#d29a55", toast: "#a9682d" }),
  pistachio: model({ shape: ball(0.05, 8), color: "#94b944", size: [1.2, 0.3, 0.5] }),
  lemon: model({ shape: disc(0.17, 0.05), color: "#f0c419" }, { shape: disc(0.145, 0.054), color: "#fff3a8" }, { shape: disc(0.12, 0.057, 8), color: "#f7dc55" }),
  tomato: model({ shape: ball(0.12), color: "#d92c17", toast: "#f0633a" }, { shape: ball(0.04, 8), color: "#4d8a34", at: [0, 0.11, 0], size: [1, 0.3, 1] }),
  cucumber: model({ shape: disc(0.16, 0.04), color: "#3e8a2e" }, { shape: disc(0.14, 0.044), color: "#dcefb0" }, { shape: disc(0.07, 0.047, 6), color: "#c2dd8c" }),
  sprout: model({ shape: arc(0.07, 0.013, 3.4), color: "#f8f3df" }, { shape: ball(0.036, 10), color: "#a9b84a", at: [0.07, 0, 0], size: [1, 1.3, 1] }),
  chickpea: model({ shape: ball(0.075, 12), color: "#d99a3c", toast: "#b86a1e", lumpy: 0.08 }),

  // the main pieces
  drumstick: model(
    { shape: spun([[0, -0.03], [0.09, 0], [0.155, 0.1], [0.16, 0.19], [0.115, 0.31], [0.055, 0.42], [0.04, 0.46]]), color: "#b4551b", toast: "#7a2c0c", lumpy: 0.06 },
    { shape: new THREE.CylinderGeometry(0.03, 0.034, 0.2, 10), color: "#f6ecd8", at: [0, 0.53, 0] },
    { shape: ball(0.045, 10), color: "#fdf6e6", at: [0.022, 0.63, 0] }, { shape: ball(0.045, 10), color: "#fdf6e6", at: [-0.022, 0.63, 0] },
  ),
  chicken: model({ shape: ball(0.17, 22), color: "#c4682a", toast: "#86350f", size: [1.15, 0.75, 0.9], lumpy: 0.2 }),
  mutton: model(
    { shape: ball(0.19, 22), color: "#7d3214", toast: "#4d1a08", size: [1.1, 0.75, 0.95], lumpy: 0.22 },
    { shape: disc(0.06, 0.2), color: "#f1e2c4", at: [0.06, 0.06, 0], turn: [0.2, 0, 0.2] }, { shape: disc(0.03, 0.21), color: "#b4552b", at: [0.06, 0.06, 0], turn: [0.2, 0, 0.2] },
  ),
  grilled: model(
    { shape: ball(0.24, 22), color: "#d98e44", toast: "#b0601f", size: [1.35, 0.4, 0.75], lumpy: 0.08 },
    ...[-0.16, 0, 0.16].map((x): Part => ({ shape: box(0.035, 0.03, 0.3, 0.01), color: "#4e2009", at: [x, 0.082 - Math.abs(x) * 0.09, 0], turn: [0, 0.35, 0] })),
  ),
  egg: model(
    { shape: new THREE.SphereGeometry(0.17, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), color: "#fffdf6", size: [1, 0.85, 1.28] },
    { shape: disc(0.17, 0.012), color: "#fffdf6", size: [1, 1, 1.28] },
    { shape: ball(0.09, 16), color: "#f5a81c", toast: "#ffc94a", at: [0, 0.005, 0], size: [1, 0.4, 1.05] },
  ),
  scrambled: model({ shape: ball(0.09, 14), color: "#ffd75e", toast: "#fff1b8", size: [1.2, 0.6, 0.9], lumpy: 0.3 }),
  paneer: model({ shape: box(0.21, 0.17, 0.21), color: "#fdf4de", toast: "#f0cf93" }),
  tikka: model({ shape: box(0.21, 0.18, 0.21), color: "#ee8f34", toast: "#8f330e" }),
  glazed: model({ shape: ball(0.165, 20), color: "#a5330f", toast: "#5e1606", lumpy: 0.16 }),
  prawn: model(...prawnBeads,
    { shape: new THREE.ConeGeometry(0.06, 0.13, 8), color: "#c93a16", at: [-0.03, -0.2, 0.03], turn: [0.3, 0, 1.2] }, { shape: new THREE.ConeGeometry(0.06, 0.13, 8), color: "#c93a16", at: [-0.03, -0.2, -0.03], turn: [-0.3, 0, 1.2] }),
  crab: model(
    { shape: ball(0.33, 26), color: "#df481d", toast: "#a82a0c", at: [0, 0.14, 0], size: [1.15, 0.5, 0.85], lumpy: 0.04 },
    { shape: ball(0.035, 10), color: "#1c0d08", at: [0.09, 0.26, 0.25] }, { shape: ball(0.035, 10), color: "#1c0d08", at: [-0.09, 0.26, 0.25] },
    ...crabLegs, ...crabClaws,
  ),
  fish: model(
    { shape: ball(0.3, 30), color: "#d98a2c", toast: "#8f440f", size: [1.9, 0.42, 0.8], lumpy: 0.05 },
    { shape: new THREE.ConeGeometry(0.22, 0.34, 16), color: "#b5651d", toast: "#7b390c", at: [0.66, 0, 0], turn: [0, 0, Math.PI / 2], size: [1, 1, 0.3] },
    { shape: ball(0.03, 8), color: "#fff4dc", at: [-0.42, 0.075, 0.08] }, { shape: ball(0.017, 8), color: "#1d0f08", at: [-0.42, 0.1, 0.085] },
    ...[-0.2, 0, 0.2].map((x): Part => ({ shape: box(0.03, 0.03, 0.3, 0.01), color: "#6a2b0a", at: [x, 0.115 - Math.abs(x) * 0.06, 0], turn: [0, 0.4, 0] })),
  ),

  // breads, breakfast and street food
  dosa: model(
    { shape: new THREE.CylinderGeometry(0.2, 0.24, 2.15, 48, 40, true), color: "#e3a043", toast: "#a85a17", turn: [0, 0, Math.PI / 2] },
    { shape: new THREE.CylinderGeometry(0.14, 0.17, 2.1, 32, 20, true), color: "#f3d08a", turn: [0, 0, Math.PI / 2] },
    ...[-1, 1].flatMap((side) => [0, 1, 2].map((i): Part => ({ shape: ball(0.09, 12), color: "#f0c33c", toast: "#d99a1f", at: [side * (0.96 + (i % 2) * 0.05), (i - 1) * 0.06, (i % 2) * 0.1 - 0.05], lumpy: 0.2 }))),
  ),
  redDosa: model(
    { shape: new THREE.CylinderGeometry(0.2, 0.24, 2.15, 48, 40, true), color: "#d97a2c", toast: "#8e2f0c", turn: [0, 0, Math.PI / 2] },
    { shape: new THREE.CylinderGeometry(0.14, 0.17, 2.1, 32, 20, true), color: "#b3270f", turn: [0, 0, Math.PI / 2] },
    ...[-1, 1].flatMap((side) => [0, 1, 2].map((i): Part => ({ shape: ball(0.09, 12), color: "#f0c33c", toast: "#c9401a", at: [side * (0.96 + (i % 2) * 0.05), (i - 1) * 0.06, (i % 2) * 0.1 - 0.05], lumpy: 0.2 }))),
  ),
  idli: model({ shape: spun([[0, 0], [0.2, 0.01], [0.31, 0.07], [0.325, 0.1], [0.28, 0.16], [0.16, 0.205], [0, 0.215]]), color: "#fdfaf2", toast: "#f1ead9" }),
  vada: model({ shape: new THREE.TorusGeometry(0.21, 0.115, 16, 36), color: "#b8691f", toast: "#7c3b0d", turn: [Math.PI / 2, 0, 0], lumpy: 0.07 }),
  coconutChutney: cup("#f7f3e4"),
  greenChutney: cup("#5f9a35"),
  tamarindChutney: cup("#6b2a10"),
  sambar: cup("#d0661c"),
  chole: cup("#9a4a16"),
  raita: cup("#fbf7ec"),
  pavVada: model(
    { shape: patty(0.4, 0.16), color: "#efc98a", toast: "#d99c4e" },
    { shape: disc(0.4, 0.03), color: "#6fa83a", at: [0, 0.17, 0] },
    { shape: ball(0.31, 26), color: "#dca03a", toast: "#a9601a", at: [0, 0.3, 0], size: [1, 0.62, 1], lumpy: 0.07 },
    { shape: dome(0.42), color: "#c9752a", toast: "#a2521a", at: [0, 0.4, 0], size: [1, 0.72, 1] },
  ),
  dabeli: model(
    { shape: patty(0.4, 0.16), color: "#efc98a", toast: "#d99c4e" },
    { shape: ball(0.36, 26), color: "#8e3517", toast: "#c4662a", at: [0, 0.24, 0], size: [1.05, 0.4, 1.05], lumpy: 0.09 },
    ...Array.from({ length: 12 }, (_, i): Part => ({ shape: ball(0.035, 8), color: ["#c3122b", "#f2d06b", "#d29a55"][i % 3], at: [Math.cos(i * 0.52) * 0.39, 0.25 + (i % 2) * 0.04, Math.sin(i * 0.52) * 0.39] })),
    { shape: dome(0.42), color: "#c9752a", toast: "#a2521a", at: [0, 0.33, 0], size: [1, 0.68, 1] },
  ),
  pav: model({ shape: box(0.5, 0.26, 0.5, 0.11), color: "#c9752a", toast: "#e3a457", at: [0, 0.14, 0] }, { shape: box(0.47, 0.1, 0.47, 0.04), color: "#f6e3ba", at: [0, 0.05, 0] }),
  puri: model(
    { shape: new THREE.SphereGeometry(0.25, 26, 18, 0, Math.PI * 2, 0.62, Math.PI - 0.62), color: "#dfa04a", toast: "#b86f22", at: [0, 0.23, 0], lumpy: 0.03 },
    { shape: disc(0.155, 0.02), color: "#6f8f2a", at: [0, 0.41, 0] },
    { shape: ball(0.05, 10), color: "#e8c878", at: [0.03, 0.43, 0.02] }, { shape: ball(0.045, 10), color: "#8a5a22", at: [-0.05, 0.43, -0.03] },
  ),
  bhatura: model({ shape: ball(0.52, 36), color: "#e8b25c", toast: "#b9742a", at: [0, 0.24, 0], size: [1.1, 0.5, 0.95], lumpy: 0.05 }),
  paratha: model({ shape: new THREE.CylinderGeometry(0.72, 0.72, 0.045, 48, 1), color: "#e3b56d" }, { shape: new THREE.RingGeometry(0, 0.71, 48, 24), color: "#ebc27c", toast: "#8f4a14", at: [0, 0.024, 0], turn: [-Math.PI / 2, 0, 0] }),
  butter: model({ shape: box(0.17, 0.08, 0.15), color: "#ffe37a" }),
  roll: model(
    { shape: new THREE.CylinderGeometry(0.2, 0.2, 1.25, 32, 24), color: "#e6b673", toast: "#a0561a", turn: [0, 0, Math.PI / 2] },
    { shape: new THREE.CylinderGeometry(0.215, 0.215, 0.62, 32, 1), color: "#fbf5e8", at: [0.34, 0, 0], turn: [0, 0, Math.PI / 2] },
    { shape: new THREE.CylinderGeometry(0.218, 0.218, 0.07, 32, 1), color: "#d9411e", at: [0.12, 0, 0], turn: [0, 0, Math.PI / 2] },
    ...Array.from({ length: 7 }, (_, i): Part => ({ shape: ball(0.075, 12), color: ["#b4551b", "#b4551b", "#c77fb2", "#5fa53c"][i % 4], at: [-0.63, Math.cos(i * 0.9) * 0.1, Math.sin(i * 0.9) * 0.1], lumpy: 0.2 })),
  ),
  papad: model({ shape: disc(0.42, 0.012, 40), color: "#f0cf83", toast: "#c98e38" }),

  // sweets
  jamun: model({ shape: ball(0.225, 28), color: "#6e2a0c", toast: "#8f3d12" }),
  rasmalai: model({ shape: patty(0.27, 0.17), color: "#fbeeb8", toast: "#f3dc8a" }),
  brownie: model(
    { shape: box(0.5, 0.27, 0.42), color: "#3b1b0c", toast: "#24100a", at: [0, 0.135, 0] },
    { shape: box(0.5, 0.05, 0.42, 0.02), color: "#5b2f18", toast: "#402010", at: [0, 0.27, 0] },
    ...[[-0.13, 0.08], [0.1, -0.09], [0.16, 0.1], [-0.07, -0.1]].map(([x, z]): Part => ({ shape: ball(0.045, 8), color: "#d3a368", at: [x, 0.3, z], lumpy: 0.3 })),
  ),
  chikki: model(
    { shape: box(0.5, 0.09, 0.5, 0.03), color: "#a85a14", toast: "#c97a22", at: [0, 0.05, 0] },
    ...Array.from({ length: 25 }, (_, i): Part => ({ shape: pill(0.038, 0.035), color: i % 3 ? "#e8bd78" : "#d29a55", at: [((i % 5) - 2) * 0.095, 0.1, (Math.floor(i / 5) - 2) * 0.095], turn: [Math.PI / 2, 0, i * 1.9] })),
  ),
  cherry: model({ shape: ball(0.085, 14), color: "#b8102a" }),
} satisfies Record<string, THREE.BufferGeometry>;

export type ModelName = keyof typeof MODELS;
