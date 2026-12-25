import { describe, expect, it } from "vitest";
import { query } from "@/db";
import { questionFor } from "@/agent/decide";
import type { GenieEvent } from "@/agent/events";
import { gate } from "@/agent/gate";
import { runGenie } from "@/agent/genie";
import { understand } from "@/agent/understand";
import { viewCart } from "@/commerce/cart";
import type { ProfileInput, User } from "@/commerce/users";
import { findDish, newUser, OPEN } from "./helpers";

/** Chats with the built-in brain, so these tests need no key and always give the same answer. */
async function chatAs(profile: ProfileInput) {
  const user = await newUser(profile);
  const send = async (message: string) => {
    const events: GenieEvent[] = [];
    await runGenie(user, message, (e) => events.push(e), "rules");
    const text = events.map((e) => (e.type === "text" ? e.delta : "")).join("");
    return { text, events, has: (type: GenieEvent["type"]) => events.some((e) => e.type === type) };
  };
  const orders = async () => (await query("SELECT id FROM orders WHERE user_id = $1", [user.id])).length;
  return { user, send, orders };
}

describe("understanding", () => {
  it.each(["yes", "Yes please!", "ok", "haan kar do", "go ahead", "yes, order it"])("%s is a yes", (text) => {
    expect(understand(text).yes).toBe(true);
  });
  it.each(["ok but make it two", "sure?", "yes but no peanuts", "not yet", "is it spicy?"])("%s is not a yes", (text) => {
    expect(understand(text).yes).toBe(false);
  });
  it("reads limits in English and Hinglish", () => {
    expect(understand("something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian")).toMatchObject({
      maxTotal: 300, maxEta: 30, minSpice: 3, avoid: ["peanut"], vegOnly: true, quantity: undefined,
    });
    expect(understand("kuch teekha 300 ke andar, bina moongfali")).toMatchObject({ maxTotal: 300, minSpice: 3, avoid: ["peanut"], hinglish: true });
  });
});

describe("ask or act", () => {
  const empty = { items: [] } as any;
  it("asks when there is nothing to go on", () => {
    expect(questionFor(understand("something nice"), empty, false)).not.toBeNull();
    expect(questionFor(understand("make it two"), empty, false)).not.toBeNull();
  });
  it("acts when one clue is enough, or when it has already asked", () => {
    expect(questionFor(understand("something spicy"), empty, false)).toBeNull();
    expect(questionFor(understand("surprise me"), empty, false)).toBeNull();
    expect(questionFor(understand("something nice"), empty, true)).toBeNull();
  });
});

describe("a conversation", () => {
  it("edits the cart over several messages and orders only after yes", async () => {
    const { send, orders, user } = await chatAs({ diet: "veg", allergens: ["peanut"] });
    expect((await send("something spicy under 300")).has("preview")).toBe(true);
    await send("make it two");
    expect((await viewCart(user)).item_count).toBe(2);
    expect(await orders()).toBe(0);
    expect((await send("yes")).has("order")).toBe(true);
    expect(await orders()).toBe(1);
  });
  it("does not take a late yes as agreement to an old preview", async () => {
    const { send, orders } = await chatAs({ diet: "veg" });
    await send("masala dosa");
    await send("hello"); // the talk moved on
    const late = await send("yes");
    expect(await orders()).toBe(0);
    expect(late.has("preview")).toBe(true);
    await send("yes");
    expect(await orders()).toBe(1);
  });
  it("explains an allergen and offers something safe instead", async () => {
    const { send, user } = await chatAs({ city: "Chennai", allergens: ["shellfish"] });
    expect((await send("I want prawn curry")).text).toMatch(/contains shellfish.*safe option/);
    await send("yes");
    const cart = await viewCart(user);
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].allergens).not.toContain("shellfish");
  });
  it("asks twice above ₹2,000", async () => {
    const { send, orders } = await chatAs({ city: "Mumbai", diet: "veg" });
    await send("order 12 paneer biryanis for the office");
    expect((await send("yes")).text).toMatch(/above ₹2,000/);
    expect(await orders()).toBe(0);
    await send("yes");
    expect(await orders()).toBe(1);
  });
  it("keeps the price limit through a yes, and drops it with a new request", async () => {
    // Nothing in Hyderabad costs under ₹150, so agreeing to "something" must not buy a ₹272 dish.
    const { send, user } = await chatAs({ city: "Hyderabad", diet: "veg", allergens: ["tree_nut"] });
    await send("a dessert under 150");
    await send("yes");
    expect((await viewCart(user)).items).toEqual([]);
    await send("masala dosa");
    expect((await viewCart(user)).items).toHaveLength(1);
  });
  it("remembers a limit for the rest of the chat", async () => {
    const { send, user } = await chatAs({ diet: "veg" });
    await send("I am allergic to dairy, find me dinner");
    await send("actually kadai paneer");
    expect((await viewCart(user)).items.some((i) => i.allergens.includes("dairy"))).toBe(false);
  });
});

describe("the gate", () => {
  const context = async (user: User, text: string) =>
    ({ user, wish: understand(text), state: { avoid: understand(text).avoid, maxTotal: understand(text).maxTotal }, cart: await viewCart(user), mayReplaceCart: false, searches: 0 });

  it("never lets a brain place an order, or cancel without being asked", async () => {
    const ctx = await context(await newUser(), "something spicy");
    expect((await gate("place_order", { confirmation_id: "x" }, ctx)).allow).toBe(false);
    expect((await gate("cancel_order", { order_id: "x" }, ctx)).allow).toBe(false);
  });
  it("holds the model to what the user just said", async () => {
    const ctx = await context(await newUser(), "under 200, no dairy");
    const dairy = await findDish(`${OPEN} AND 'dairy' = ANY(d.allergens) AND d.price < 200`);
    const pricey = await findDish(`${OPEN} AND d.allergens = '{}' AND d.price > 200`);
    expect((await gate("add_to_cart", { dish_id: dairy.id }, ctx)).allow).toBe(false);
    expect((await gate("add_to_cart", { dish_id: pricey.id }, ctx)).allow).toBe(false);
    expect(await gate("search_restaurants", { max_price: 900 }, ctx)).toMatchObject({ args: { max_price: 200, exclude_allergens: ["dairy"] } });
  });
});

describe("offering something close", () => {
  it("offers a veg biryani to a vegetarian who asks for chicken biryani", async () => {
    const { send, user } = await chatAs({ diet: "veg", city: "Mumbai" });
    expect((await send("chicken biryani for two")).text).toMatch(/does not fit a veg diet.*(Veg Dum|Paneer) Biryani/);
    await send("yes");
    expect((await viewCart(user)).items[0]).toMatchObject({ quantity: 2, name: expect.stringMatching(/Biryani/) });
  });
});
