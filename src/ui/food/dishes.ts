/**
 * How to plate every dish on the menu. A dish is a vessel, something to fill it with,
 * and layers of ingredients that fall in one after the other.
 */
import type { ModelName } from "./models";

export type Vessel = "bowl" | "pot" | "leaf" | "plate";

export interface Layer {
  model: ModelName;
  count: number;
  /** pile: spread over the dish. ring: a circle. at: exact places. */
  place: "pile" | "ring" | "at";
  /** How far from the middle. */
  r?: number;
  /** Lift above the food's surface. */
  y?: number;
  at?: [number, number, number][];
  size?: number;
  /** Colours a white model, such as grains of rice. */
  tint?: string;
  /** Lay the model down. Radians around x and z. */
  tilt?: [number, number];
  /** Turn around the upright axis. Left out, every piece gets its own. */
  turn?: number;
  shine?: number;
}

export interface Dish { vessel: Vessel; hot: boolean; /** Liquid is flat and shiny. A mound is a heap of this height. */ liquid?: string; mound?: [color: string, height: number]; layers: Layer[] }

const pile = (model: ModelName, count: number, more: Partial<Layer> = {}): Layer => ({ model, count, place: "pile", ...more });
const ring = (model: ModelName, count: number, r: number, more: Partial<Layer> = {}): Layer => ({ model, count, r, place: "ring", ...more });
const put = (model: ModelName, at: [number, number, number][], more: Partial<Layer> = {}): Layer => ({ model, count: at.length, at, place: "at", ...more });

const LYING: [number, number] = [Math.PI / 2 - 0.12, 0];
const herbs = (count = 9) => pile("leaf", count, { r: 0.6, y: 0.05 });

const biryani = (...main: Layer[]): Dish => ({
  vessel: "pot", hot: true, mound: ["#d18a22", 0.34],
  layers: [
    pile("grain", 330, { tint: "#fff4d8", size: 1.15 }), pile("grain", 240, { tint: "#f3b52e", y: 0.02, size: 1.15 }), pile("grain", 80, { tint: "#e2711d", y: 0.03 }),
    ...main,
    pile("friedOnion", 16, { r: 0.62, y: 0.06 }), pile("cashew", 6, { r: 0.6, y: 0.07 }), herbs(8),
  ],
});
const friedRice = (color: string, grain: string, ...more: Layer[]): Dish => ({
  vessel: "bowl", hot: true, mound: [color, 0.3],
  layers: [
    pile("grain", 420, { tint: grain, size: 1.1 }), pile("cube", 16, { tint: "#ef7d22", size: 0.7, y: 0.03 }), pile("bead", 14, { tint: "#5fae3f", size: 0.8, y: 0.03 }),
    ...more,
  ],
});
const curry = (color: string, ...layers: Layer[]): Dish => ({ vessel: "bowl", hot: true, liquid: color, layers });
const dry = (color: string, ...layers: Layer[]): Dish => ({ vessel: "bowl", hot: true, mound: [color, 0.12], layers });
const salad = (...layers: Layer[]): Dish => ({ vessel: "plate", hot: false, mound: ["#7fae3c", 0.16], layers: [pile("lettuce", 12, { r: 0.68 }), ...layers] });
const onLeaf = (...layers: Layer[]): Dish => ({ vessel: "leaf", hot: true, layers });
const onPlate = (hot: boolean, ...layers: Layer[]): Dish => ({ vessel: "plate", hot, layers });

/** First match wins, so special names come before general ones. */
const DISHES: [RegExp, Dish][] = [
  // biryani
  [/mutton biryani/i, biryani(ring("mutton", 5, 0.42, { y: 0.08, size: 1.25 }))],
  [/egg biryani/i, biryani(ring("egg", 4, 0.4, { y: 0.14, tilt: [0.25, 0.1], size: 1.15 }))],
  [/paneer biryani/i, biryani(ring("tikka", 6, 0.42, { y: 0.09 }), ring("tikka", 1, 0, { y: 0.12 }))],
  [/veg.*biryani/i, biryani(pile("cube", 15, { tint: "#ef7d22", y: 0.06, size: 1.2 }), pile("bead", 18, { tint: "#5fae3f", y: 0.05 }), ring("pepper", 5, 0.4, { y: 0.08 }))],
  [/biryani/i, biryani(ring("drumstick", 3, 0.2, { y: 0.14, tilt: LYING, size: 1.05 }), ring("lemon", 2, 0.66, { y: 0.06, tilt: [0.4, 0] }))],

  // South Indian
  [/mysore/i, onLeaf(put("redDosa", [[0, 0.24, -0.18]], { turn: 0.12, size: 0.95 }), put("coconutChutney", [[-0.5, 0, 0.48]], { turn: 0 }), put("tamarindChutney", [[0.02, 0, 0.58]], { turn: 0 }), put("sambar", [[0.54, 0, 0.44]], { turn: 0, size: 1.1 }))],
  [/dosa/i, onLeaf(put("dosa", [[0, 0.24, -0.18]], { turn: 0.12, size: 0.95 }), put("coconutChutney", [[-0.5, 0, 0.48]], { turn: 0 }), put("greenChutney", [[0.02, 0, 0.58]], { turn: 0 }), put("sambar", [[0.54, 0, 0.44]], { turn: 0, size: 1.1 }))],
  [/idli/i, onLeaf(put("idli", [[-0.42, 0, -0.2], [0.24, 0, -0.34], [-0.1, 0.17, -0.16]]), put("coconutChutney", [[-0.4, 0, 0.46]], { turn: 0 }), put("sambar", [[0.34, 0, 0.36]], { turn: 0, size: 1.5 }), put("curryLeaf", [[-0.1, 0.4, -0.14], [0.02, 0.4, -0.1], [0.3, 0.27, 0.34]]))],
  [/medu/i, onLeaf(put("vada", [[-0.46, 0.11, -0.16], [0.18, 0.11, -0.34], [-0.1, 0.3, -0.18]]), put("coconutChutney", [[-0.3, 0, 0.48]], { turn: 0 }), put("sambar", [[0.42, 0, 0.32]], { turn: 0, size: 1.45 }), put("curryLeaf", [[0.38, 0.27, 0.3], [0.5, 0.27, 0.36]]))],
  [/upma/i, { ...friedRice("#f1e2b4", "#fff6d9"), layers: [pile("crumb", 170, { tint: "#fdf0c8" }), pile("bead", 14, { tint: "#5fae3f", size: 0.8, y: 0.03 }), pile("cube", 10, { tint: "#ef7d22", size: 0.7, y: 0.03 }), pile("cashew", 7, { r: 0.55, y: 0.06 }), pile("curryLeaf", 7, { r: 0.6, y: 0.06 }), ring("redChilli", 2, 0.3, { y: 0.07 })] }],
  [/lemon rice/i, { ...friedRice("#eccb35", "#fff08a"), layers: [pile("grain", 280, { tint: "#ffe95c" }), pile("peanut", 14, { r: 0.66, y: 0.05 }), pile("curryLeaf", 8, { r: 0.62, y: 0.06 }), ring("redChilli", 3, 0.36, { y: 0.07 }), ring("lemon", 3, 0.6, { y: 0.06, tilt: [0.4, 0] })] }],
  [/chettinad/i, curry("#7a2a0e", ring("chicken", 5, 0.44, { y: 0.03, size: 1.2 }), put("drumstick", [[-0.16, 0.12, 0.05]], { tilt: LYING, turn: 0.8 }), pile("curryLeaf", 8, { r: 0.6, y: 0.06 }), ring("redChilli", 3, 0.62, { y: 0.04 }))],

  // Chinese
  [/schezwan/i, friedRice("#c8461c", "#ec6f34", pile("redPepper", 7, { r: 0.6, y: 0.05 }), pile("pepper", 5, { r: 0.6, y: 0.05 }), ring("redChilli", 3, 0.3, { y: 0.08 }))],
  [/egg fried rice/i, friedRice("#ecd9a6", "#fff3d2", pile("scrambled", 16, { r: 0.66, y: 0.05 }), pile("leaf", 7, { r: 0.6, y: 0.06 }))],
  [/noodles/i, { vessel: "bowl", hot: true, mound: ["#b0651f", 0.26], layers: [pile("noodle", 30, { r: 0.42, tint: "#eab663", tilt: [0.15, 0.1], shine: 0.6 }), pile("shred", 26, { r: 0.6, y: 0.07, tint: "#ef7d22" }), pile("shred", 18, { r: 0.6, y: 0.08, tint: "#a8cf6a" }), pile("pepper", 7, { r: 0.55, y: 0.09 }), pile("redPepper", 5, { r: 0.5, y: 0.09 })] }],
  [/manchurian/i, curry("#6e1d0a", ring("glazed", 6, 0.5, { y: 0.06, size: 1.15, shine: 0.75 }), ring("glazed", 3, 0.2, { y: 0.24, size: 1.15, shine: 0.75 }), pile("cube", 18, { tint: "#6fb23f", size: 0.5, r: 0.6, y: 0.24 }))],
  [/kung pao/i, dry("#7d2a0d", ring("chicken", 8, 0.52, { y: 0.08, shine: 0.6 }), ring("chicken", 4, 0.24, { y: 0.2, shine: 0.6 }), pile("peanut", 14, { r: 0.6, y: 0.24 }), ring("redChilli", 5, 0.42, { y: 0.26 }), pile("pepper", 6, { r: 0.6, y: 0.2 }))],
  [/chilli paneer/i, dry("#8e2a10", ring("tikka", 8, 0.54, { y: 0.09, shine: 0.6 }), ring("tikka", 4, 0.22, { y: 0.22, shine: 0.6 }), pile("pepper", 9, { r: 0.62, y: 0.22 }), pile("redPepper", 6, { r: 0.55, y: 0.24 }), pile("onionRing", 4, { r: 0.5, y: 0.26, size: 0.8 }))],

  // street food
  [/pav bhaji/i, onPlate(true, put("chole", [[-0.32, 0, 0.12]], { size: 1.95, turn: 0 }), put("butter", [[-0.32, 0.36, 0.12]], { turn: 0.4 }), put("leaf", [[-0.5, 0.35, 0.2], [-0.14, 0.35, 0.02]]), put("pav", [[0.5, 0, -0.32], [0.55, 0, 0.3]], { turn: 0.2 }), put("onionRing", [[0.02, 0.03, 0.78], [-0.1, 0.03, -0.72]]), put("lemon", [[0.2, 0.04, -0.78]]))],
  [/vada pav/i, onPlate(true, put("pavVada", [[-0.36, 0, -0.16], [0.46, 0, -0.06]], { size: 0.98 }), put("greenChilli", [[-0.1, 0.05, 0.6], [0.1, 0.05, 0.7]], { size: 1.3 }), put("greenChutney", [[-0.56, 0, 0.54]], { size: 0.85, turn: 0 }), put("tamarindChutney", [[0.56, 0, 0.6]], { size: 0.8, turn: 0 }))],
  [/dabeli/i, onPlate(true, put("dabeli", [[-0.36, 0, -0.16], [0.46, 0, -0.06]], { size: 0.98 }), put("tamarindChutney", [[-0.05, 0, 0.64]], { size: 0.9, turn: 0 }), pile("bead", 18, { tint: "#c3122b", r: 0.9, size: 0.6, y: 0.02 }), pile("peanut", 8, { r: 0.9, y: 0.03 }))],
  [/pani puri/i, onPlate(false, ring("puri", 6, 0.62, { size: 0.98, turn: 0 }), put("greenChutney", [[0, 0, 0]], { size: 1.15, turn: 0 }))],
  [/bhel/i, { vessel: "bowl", hot: false, mound: ["#d9a04a", 0.32], layers: [pile("bead", 110, { tint: "#fdf3da", size: 1.05 }), pile("cube", 20, { tint: "#d9301a", size: 0.8, y: 0.04 }), pile("cube", 14, { tint: "#d88fc0", size: 0.7, y: 0.04 }), pile("shred", 60, { tint: "#f4c531", size: 0.7, y: 0.07, r: 0.6 }), herbs(9)] }],
  [/roll/i, onPlate(true, put("roll", [[0, 0.2, -0.26], [0.02, 0.2, 0.24]], { turn: 0.28, size: 1.1 }), put("greenChutney", [[-0.62, 0, 0.62]], { size: 0.8, turn: 0 }), put("onionRing", [[0.7, 0.03, -0.62], [0.5, 0.04, 0.76]]), put("lemon", [[-0.7, 0.05, -0.6]]))],

  // healthy
  [/sprouts/i, { vessel: "bowl", hot: false, mound: ["#a9b84a", 0.26], layers: [pile("sprout", 80, { y: 0.03 }), pile("cube", 20, { tint: "#d9301a", y: 0.05 }), pile("cube", 14, { tint: "#d88fc0", size: 0.8, y: 0.05 }), pile("bead", 14, { tint: "#c3122b", size: 0.8, y: 0.06 }), herbs(8), ring("lemon", 2, 0.6, { y: 0.06, tilt: [0.4, 0] })] }],
  [/tikka salad/i, salad(ring("cucumber", 6, 0.72, { y: 0.08, tilt: [0.3, 0] }), ring("tomato", 5, 0.52, { y: 0.1 }), ring("tikka", 5, 0.3, { y: 0.14 }), put("tikka", [[0, 0.3, 0]]), pile("onionRing", 4, { r: 0.6, y: 0.14 }))],
  [/quinoa/i, salad(pile("bead", 170, { tint: "#ecd9a8", size: 0.62, r: 0.62, y: 0.09 }), ring("cucumber", 5, 0.66, { y: 0.1, tilt: [0.3, 0] }), ring("tomato", 5, 0.42, { y: 0.14 }), pile("bead", 14, { tint: "#c3122b", size: 0.9, y: 0.14 }), herbs(8))],
  [/grilled chicken/i, { vessel: "bowl", hot: true, mound: ["#eadfbf", 0.2], layers: [pile("grain", 150, { tint: "#fff6e0" }), pile("lettuce", 5, { r: 0.7 }), ring("tomato", 4, 0.62, { y: 0.06 }), ring("cucumber", 4, 0.6, { y: 0.07, tilt: [0.3, 0] }), put("grilled", [[-0.12, 0.14, -0.12], [0.12, 0.2, 0.14]], { turn: 0.4, size: 1.15 })] }],
  [/khichdi/i, { vessel: "bowl", hot: true, mound: ["#e3b53a", 0.12], layers: [pile("bead", 170, { tint: "#f3cf5b", size: 0.6 }), pile("bead", 20, { tint: "#5fae3f", size: 0.8, y: 0.03 }), pile("cube", 12, { tint: "#ef7d22", size: 0.7, y: 0.03 }), put("butter", [[0, 0.03, 0]]), herbs(8)] }],

  // desserts
  [/gulab jamun/i, { vessel: "bowl", hot: false, liquid: "#c9781c", layers: [ring("jamun", 4, 0.4, { y: 0.05, shine: 0.9 }), put("jamun", [[0, 0.27, 0]], { shine: 0.9 }), pile("pistachio", 16, { r: 0.45, y: 0.26 })] }],
  [/rasmalai/i, { vessel: "bowl", hot: false, liquid: "#fbedbd", layers: [ring("rasmalai", 4, 0.42, { y: -0.04 }), pile("shred", 18, { tint: "#e2711d", size: 0.55, r: 0.7, y: 0.12 }), pile("pistachio", 22, { r: 0.7, y: 0.13 })] }],
  [/custard/i, { vessel: "bowl", hot: false, liquid: "#fbdc74", layers: [pile("cube", 14, { tint: "#ffd23c", size: 1.5, r: 0.65, y: 0.02 }), pile("cube", 12, { tint: "#fff1d6", size: 1.5, r: 0.65, y: 0.02 }), pile("bead", 14, { tint: "#6b1f52", size: 1.7, r: 0.6, y: 0.03 }), pile("bead", 22, { tint: "#c3122b", size: 0.9, y: 0.04 }), put("cherry", [[0, 0.09, 0]]), put("leaf", [[0.12, 0.09, 0.02]])] }],
  [/brownie/i, onPlate(false, put("brownie", [[-0.32, 0, -0.1], [0.34, 0, 0.08]], { turn: 0.35, size: 1.1 }), put("brownie", [[0.02, 0.33, -0.02]], { turn: 0.9, size: 1.1 }), put("cherry", [[0.02, 0.72, -0.02]]), pile("crumb", 26, { tint: "#4a2412", r: 0.95, y: 0.02 }))],
  [/chikki/i, onPlate(false, put("chikki", [[-0.34, 0, -0.26], [0.34, 0, -0.2], [0.02, 0, 0.4]], { turn: 0.25, size: 1.15 }), put("chikki", [[0.02, 0.13, 0.02]], { turn: 0.8, size: 1.15 }), pile("peanut", 14, { r: 0.95, y: 0.03 }))],

  // North Indian
  [/chole/i, onPlate(true, put("bhatura", [[0.34, 0, -0.26]], { size: 1.05, turn: 0.5 }), put("chole", [[-0.4, 0, 0.26]], { size: 1.8, turn: 0 }), put("chickpea", [[-0.5, 0.32, 0.2], [-0.32, 0.32, 0.14], [-0.4, 0.32, 0.38], [-0.24, 0.32, 0.32], [-0.6, 0.32, 0.36], [-0.44, 0.33, 0.28]]), put("onionRing", [[0.44, 0.03, 0.66]]), put("greenChilli", [[0.1, 0.05, 0.8]]), put("lemon", [[0.76, 0.04, 0.36]]))],
  [/paratha/i, onPlate(true, put("paratha", [[-0.04, 0.03, -0.06], [0.03, 0.09, -0.02], [0, 0.15, -0.05]]), put("butter", [[0, 0.22, -0.04]]), put("raita", [[-0.62, 0, 0.66]], { size: 0.95, turn: 0 }), put("greenChilli", [[0.56, 0.05, 0.74]]))],
  [/dal makhani/i, curry("#54210f", pile("bead", 50, { tint: "#3a140a", size: 0.8, y: -0.01 }), put("swirl", [[0, 0.03, 0]], { size: 1.25 }), put("butter", [[0.1, 0.04, 0.08]], { size: 0.9 }), pile("leaf", 5, { r: 0.6, y: 0.03 }))],
  [/paneer butter/i, curry("#e4661c", ring("paneer", 6, 0.48, { y: 0.03, size: 1.15 }), ring("paneer", 1, 0, { y: 0.05, size: 1.15 }), put("swirl", [[0, 0.02, 0]], { size: 1.4 }), pile("leaf", 7, { r: 0.6, y: 0.08 }))],
  [/kadai/i, curry("#c04412", ring("paneer", 6, 0.48, { y: 0.03, size: 1.15 }), pile("pepper", 8, { r: 0.65, y: 0.08 }), pile("redPepper", 5, { r: 0.6, y: 0.09 }), pile("onionRing", 3, { r: 0.5, y: 0.1, size: 0.8 }), herbs(5))],
  [/butter chicken/i, curry("#e0561a", ring("chicken", 5, 0.46, { y: 0.03, size: 1.25 }), put("drumstick", [[-0.18, 0.1, 0.06]], { tilt: LYING, turn: 0.8 }), put("swirl", [[0.05, 0.02, 0]], { size: 1.5 }), pile("leaf", 7, { r: 0.6, y: 0.08 }))],
  [/rogan josh/i, curry("#a32410", ring("mutton", 5, 0.44, { y: 0.03, size: 1.35 }), ring("redChilli", 2, 0.66, { y: 0.03 }), herbs(8))],
  [/jeera rice/i, { ...friedRice("#f0e6cc", "#fffaf0"), layers: [pile("grain", 300, { tint: "#fffaf0" }), pile("grain", 40, { tint: "#7a4a1c", size: 0.5, y: 0.03 }), herbs(8)] }],

  // coastal
  [/thali/i, onPlate(true, pile("grain", 130, { tint: "#fffaf0", r: 0.26, y: 0.06 }), put("sambar", [[-0.62, 0, -0.18]], { turn: 0, size: 1.15 }), put("chole", [[-0.36, 0, -0.62]], { turn: 0, size: 1.15 }), put("greenChutney", [[0.26, 0, -0.7]], { turn: 0, size: 1.05 }), put("raita", [[0.7, 0, -0.32]], { turn: 0, size: 1.1 }), put("papad", [[0.5, 0.1, 0.46]], { tilt: [0.2, 0] }), put("jamun", [[-0.46, 0.17, 0.5]], { shine: 0.9, size: 0.8 }), put("lemon", [[-0.1, 0.05, 0.74]]))],
  [/fish fry/i, onLeaf(put("fish", [[0, 0.16, -0.2]], { turn: 0.18, size: 1.25 }), ring("lemon", 3, 0.62, { y: 0.03 }), put("onionRing", [[0.3, 0.03, 0.44], [0.12, 0.05, 0.5]]), put("greenChutney", [[-0.42, 0, 0.4]], { turn: 0, size: 0.9 }), pile("leaf", 7, { r: 0.7, y: 0.03 }))],
  [/crab/i, curry("#b93510", put("crab", [[0, 0.04, -0.04]], { turn: 0.25, size: 1.12 }), pile("curryLeaf", 8, { r: 0.72, y: 0.03 }), ring("redChilli", 2, 0.66, { y: 0.03 }))],
  [/prawn/i, curry("#dc6a1c", ring("prawn", 6, 0.48, { y: 0.07, tilt: [1.25, 0], size: 1.2 }), put("prawn", [[0, 0.1, 0]], { tilt: [1.25, 0], size: 1.2 }), pile("curryLeaf", 7, { r: 0.65, y: 0.06 }), ring("greenChilli", 2, 0.62, { y: 0.03 }))],
];
const ANY_CURRY = curry("#b13c14", ring("paneer", 6, 0.45, { y: 0.03 }), herbs());

export const dishFor = (name: string): Dish => DISHES.find(([pattern]) => pattern.test(name))?.[1] ?? ANY_CURRY;
