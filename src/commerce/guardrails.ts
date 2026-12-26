/**
 * The safety rules, as plain functions with no database and no AI.
 * They run on every write (add, update, preview, place), whoever the caller is:
 * Genie, Claude Desktop, a group-order guest, or a test script.
 */
import { TwiggyError } from "./errors";

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;

/** Above this total the user must confirm a second time. */
export const HIGH_VALUE_LIMIT = 2000;

export interface DishFacts {
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  allergens: string[];
}
export interface Eater { diet: Diet; allergens: string[] }

const ALLERGEN_WORDS: Record<string, string[]> = {
  dairy: ["dairy", "milk", "lactose", "paneer", "cheese", "ghee", "butter", "cream", "curd"],
  gluten: ["gluten", "wheat", "maida"],
  soy: ["soy", "soya", "soybean", "soybeans"],
  peanut: ["peanut", "groundnut", "moongfali", "mungfali", "moongphali"],
  tree_nut: ["tree_nut", "tree nut", "treenut", "almond", "cashew", "walnut", "pistachio", "kaju", "badam"],
  egg: ["egg", "anda"],
  shellfish: ["shellfish", "prawn", "shrimp", "crab", "lobster", "jhinga"],
};

/** Turns "Peanuts", "milk" or "nuts" into dataset allergen names. Unknown words are kept as they are. */
export function normaliseAllergens(input: string[]): string[] {
  const found = new Set<string>();
  for (const raw of input) {
    const word = raw.trim().toLowerCase().replace(/[\s-]+/g, " ");
    if (!word || word === "none") continue;
    // "nuts" alone is ambiguous, so the safe reading is both kinds.
    if (word === "nut" || word === "nuts") { found.add("peanut").add("tree_nut"); continue; }
    if (word === "seafood" || word === "sea food") { found.add("shellfish").add("fish"); continue; }
    const singular = word.replace(/s$/, "");
    const match = Object.entries(ALLERGEN_WORDS).find(([, words]) => words.includes(word) || words.includes(singular));
    found.add(match ? match[0] : word.replace(/ /g, "_"));
  }
  return [...found];
}

/** Allergens the dataset has no column for. We cannot check these, so we say so. */
export const untrackedAllergens = (allergens: string[]) =>
  allergens.filter((name) => !(ALLERGENS as readonly string[]).includes(name));

export const untrackedWarning = (names: string[]) =>
  `Restaurants don't label ${names.join(", ").replaceAll("_", " ")}, so please check with the kitchen.`;

export function dietAllows(diet: Diet, dish: DishFacts): boolean {
  switch (diet) {
    case "nonveg": return true;
    case "eggetarian": return dish.veg_type !== "nonveg";
    case "veg": return dish.veg_type === "veg";
    case "jain": return dish.veg_type === "veg" && dish.jain_friendly;
  }
}

/** Every reason this dish is unsafe for this person. An empty list means it is safe. */
export function safetyProblems(dish: DishFacts, eater: Eater): string[] {
  const problems = dish.allergens
    .filter((allergen) => eater.allergens.includes(allergen))
    .map((allergen) => `contains ${allergen.replace("_", " ")}`);
  // The dataset doesn't label fish, but "Fish Curry" says it in the name.
  for (const name of untrackedAllergens(eater.allergens)) {
    if (dish.name.toLowerCase().includes(name.replace(/s$/, "").replaceAll("_", " "))) problems.push(`contains ${name.replaceAll("_", " ")}`);
  }
  if (!dietAllows(eater.diet, dish)) {
    problems.push(eater.diet === "jain" ? "is not Jain-friendly" : `does not fit a ${eater.diet} diet`);
  }
  return problems;
}

export function assertSafe(dish: DishFacts, eater: Eater, details: Record<string, unknown> = {}) {
  const problems = safetyProblems(dish, eater);
  if (problems.length === 0) return;
  const code = problems.some((p) => p.startsWith("contains")) ? "allergen_blocked" : "diet_blocked";
  throw new TwiggyError(code, `${dish.name} ${problems.join(" and ")}, so it can't go in this cart.`, details);
}
