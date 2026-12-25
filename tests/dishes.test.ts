import { describe, expect, it } from "vitest";
import menu from "../data/dishes.json";
import { dishFor } from "@/ui/food/dishes";

const names = [...new Set(menu.map((dish) => dish.name.replace(/ \(.*\)$/, "")))];

describe("the 3D food", () => {
  it("has a recipe of its own for every dish on the menu", () => {
    const unknown = dishFor("something that is not on the menu");
    expect(names).toHaveLength(46);
    expect(names.filter((name) => dishFor(name) === unknown)).toEqual([]);
    expect(new Set(names.map(dishFor)).size).toBe(46);
  });
});
