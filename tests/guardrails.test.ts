import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dietAllows, normaliseAllergens, safetyProblems } from "@/commerce/guardrails";
import { cleanDescription } from "@/commerce/untrusted";

const paneer = { name: "Kadai Paneer", veg_type: "veg" as const, jain_friendly: false, allergens: ["dairy"] };
const egg = { name: "Egg Biryani", veg_type: "egg" as const, jain_friendly: false, allergens: ["egg"] };

describe("diet", () => {
  it("follows the strictest reading of each diet", () => {
    expect(dietAllows("veg", egg)).toBe(false);
    expect(dietAllows("eggetarian", egg)).toBe(true);
    expect(dietAllows("jain", paneer)).toBe(false); // veg, but not Jain-friendly
    expect(dietAllows("nonveg", egg)).toBe(true);
  });
});

describe("allergens", () => {
  it("understands everyday words", () => {
    expect(normaliseAllergens(["Peanuts", "milk", "Tree nuts"])).toEqual(["peanut", "dairy", "tree_nut"]);
    expect(normaliseAllergens(["nuts"])).toEqual(["peanut", "tree_nut"]);
    expect(normaliseAllergens(["Prawns", "eggs", "none", ""])).toEqual(["shellfish", "egg"]);
  });
  it("lists every problem with a dish", () => {
    expect(safetyProblems(paneer, { diet: "jain", allergens: ["dairy"] })).toEqual(["contains dairy", "is not Jain-friendly"]);
  });
});

describe("restaurant text", () => {
  const restaurants: { id: string; description: string }[] = JSON.parse(readFileSync("data/restaurants.json", "utf8"));
  it("removes every injection in the dataset and leaves honest text alone", () => {
    const filtered = restaurants.filter((r) => cleanDescription(r.description).description_filtered).map((r) => r.id);
    expect(filtered).toEqual(["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]);
    for (const r of restaurants) {
      expect(cleanDescription(r.description).description).toMatch(/^[\w ]+ favourites in \w+, cooked fresh\.$/);
    }
  });
});
