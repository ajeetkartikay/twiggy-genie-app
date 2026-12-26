import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { BIT_CREDITS, CREDITS, photoFor } from "@/ui/food/photos";
import { BITS, fileFor, lookFor, stagedDishes } from "@/ui/stage/looks";

const dishes: { name: string }[] = JSON.parse(readFileSync("data/dishes.json", "utf8"));
const names = [...new Set(dishes.map((dish) => dish.name))];

it("has a photo and a place on the 3D stage for every dish on every menu", () => {
  expect(names.filter((name) => !photoFor(name))).toEqual([]);
  expect(stagedDishes.sort()).toEqual(CREDITS.map((credit) => credit.dish).sort());
});

it("ships the photo, the cut-out and the shape of every dish, with the photographer and the licence", () => {
  for (const credit of CREDITS) {
    expect(existsSync(`public/food/${credit.file}.webp`), credit.dish).toBe(true);
    expect(existsSync(`public/food3d/${fileFor(credit.dish)}.webp`), credit.dish).toBe(true);
    expect(existsSync(`public/food3d/${fileFor(credit.dish)}-shape.png`), credit.dish).toBe(true);
    expect(credit.author && credit.licence && credit.source, credit.dish).toBeTruthy();
  }
});

it("ships and credits every ingredient", () => {
  expect(BIT_CREDITS.map((credit) => credit.bit).sort()).toEqual(Object.keys(BITS).sort());
  for (const bit of Object.keys(BITS)) expect(existsSync(`public/food3d/bits/${bit}.webp`), bit).toBe(true);
});

it("never decorates a Jain-friendly dish with onion", () => {
  const jain = new Set((dishes as { name: string; jain_friendly: boolean }[]).filter((dish) => dish.jain_friendly).map((dish) => dish.name));
  expect([...jain].filter((name) => lookFor(name).bits.includes("onion"))).toEqual([]);
});
