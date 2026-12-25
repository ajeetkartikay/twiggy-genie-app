/** Decides how a dish looks on the thali, from its name. */
export type Shape = "curry" | "rice" | "dosa" | "bread" | "balls" | "chunks" | "noodles" | "salad" | "blocks";
export interface Look { shape: Shape; base: string; bits: string; garnish: string; hot: boolean }

const LOOKS: [RegExp, Look][] = [
  [/biryani/i, { shape: "rice", base: "#e9a93a", bits: "#fff0c9", garnish: "#8a3b12", hot: true }],
  [/schezwan/i, { shape: "rice", base: "#c8401c", bits: "#f3a25c", garnish: "#3f8f2f", hot: true }],
  [/lemon rice/i, { shape: "rice", base: "#f2cf3c", bits: "#fff3a6", garnish: "#3f7d2a", hot: true }],
  [/rice|khichdi|upma/i, { shape: "rice", base: "#eadfbf", bits: "#fffaf0", garnish: "#4d8a34", hot: true }],
  [/dosa/i, { shape: "dosa", base: "#d98f35", bits: "#f3c777", garnish: "#5c9a3b", hot: true }],
  [/idli/i, { shape: "balls", base: "#d9682b", bits: "#fdfaf3", garnish: "#4d8a34", hot: true }],
  [/vada pav|pav bhaji|dabeli/i, { shape: "bread", base: "#c6431f", bits: "#d99a4e", garnish: "#4d8a34", hot: true }],
  [/vada/i, { shape: "balls", base: "#7a4a1c", bits: "#b8742c", garnish: "#4d8a34", hot: true }],
  [/paratha|bhature|roll/i, { shape: "bread", base: "#a8521d", bits: "#e0b06a", garnish: "#6fae45", hot: true }],
  [/noodles/i, { shape: "noodles", base: "#a65a22", bits: "#e8b765", garnish: "#4c9a3c", hot: true }],
  [/gulab jamun/i, { shape: "balls", base: "#b35a12", bits: "#6e2a0c", garnish: "#9ccc65", hot: false }],
  [/rasmalai/i, { shape: "balls", base: "#f6e2a2", bits: "#fdf3cf", garnish: "#8bc34a", hot: false }],
  [/custard/i, { shape: "salad", base: "#f7dc7a", bits: "#e4572e", garnish: "#6a994e", hot: false }],
  [/brownie|chikki/i, { shape: "blocks", base: "#2f1709", bits: "#5b2d12", garnish: "#e6c18a", hot: false }],
  [/salad|chaat|bhel|sprouts|bowl/i, { shape: "salad", base: "#7fae3c", bits: "#c6d94a", garnish: "#e5532d", hot: false }],
  [/pani puri/i, { shape: "balls", base: "#7d9a35", bits: "#dfa956", garnish: "#4d8a34", hot: false }],
  [/thali/i, { shape: "curry", base: "#d99a1f", bits: "#f3e2b3", garnish: "#4d8a34", hot: true }],
  [/dal makhani/i, { shape: "curry", base: "#5a2413", bits: "#7d3a1f", garnish: "#fbe9cf", hot: true }],
  [/butter|kadai/i, { shape: "curry", base: "#e0601a", bits: "#fbf0d6", garnish: "#4d8a34", hot: true }],
  [/chilli paneer|manchurian|kung pao/i, { shape: "chunks", base: "#8e2410", bits: "#c9501f", garnish: "#3f9b3a", hot: true }],
  [/fry/i, { shape: "chunks", base: "#b9581c", bits: "#d9822b", garnish: "#e9d24a", hot: true }],
  [/prawn|crab/i, { shape: "curry", base: "#c93a16", bits: "#ff9a6b", garnish: "#4d8a34", hot: true }],
];
const DEFAULT: Look = { shape: "curry", base: "#b13c14", bits: "#8a4a22", garnish: "#4d8a34", hot: true };

export const lookOf = (name: string): Look => LOOKS.find(([pattern]) => pattern.test(name))?.[1] ?? DEFAULT;
