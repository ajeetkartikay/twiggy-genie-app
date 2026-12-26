import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { CREDITS, photoFor } from "@/ui/food/photos";

const dishes: { name: string }[] = JSON.parse(readFileSync("data/dishes.json", "utf8"));

it("has a photo for every dish on every menu", () => {
  const names = [...new Set(dishes.map((dish) => dish.name))];
  expect(names.filter((name) => !photoFor(name))).toEqual([]);
});

it("ships every photo in both sizes, with the photographer and the licence", () => {
  for (const credit of CREDITS) {
    expect(existsSync(`public/food/${credit.file}.webp`), credit.dish).toBe(true);
    expect(existsSync(`public/food/${credit.file}-small.webp`), credit.dish).toBe(true);
    expect(credit.author && credit.licence && credit.source, credit.dish).toBeTruthy();
  }
});
