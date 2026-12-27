import { describe, expect, it } from "vitest";
import { query } from "@/db";
import type { GenieEvent } from "@/agent/events";
import { runGenie } from "@/agent/genie";
import { chatLimits, loadConversation, resetConversation } from "@/agent/conversation";
import { understand } from "@/agent/understand";
import { addToCart, viewCart } from "@/commerce/cart";
import { updateProfile, type ProfileInput, type User } from "@/commerce/users";
import { findDish, newUser, OPEN } from "./helpers";

/** A user with a dish already in the cart, talking to the built-in brain. */
async function withDish(where: string, profile: ProfileInput = {}) {
  const user = await newUser(profile);
  const dish = await findDish(`${OPEN} AND ${where}`);
  await addToCart(user, { dish_id: dish.id });
  return { user, dish, ...talk(user) };
}
function talk(user: User) {
  const say = async (message: string) => {
    const events: GenieEvent[] = [];
    await runGenie(user, message, (event) => events.push(event), "rules");
    return events.map((event) => (event.type === "text" ? event.delta : "")).join("");
  };
  const cart = async () => (await viewCart(user)).items.map((item) => item.name);
  const orders = async () => (await query("SELECT status FROM orders WHERE user_id = $1", [user.id])).map((o) => o.status);
  return { say, cart, orders };
}
const PEANUT = "'peanut' = ANY(d.allergens)";

describe("a limit said after the dish is already in the cart", () => {
  it.each(["I am allergic to peanuts, show my cart", "actually I am allergic to peanuts", "mujhe peanut allergy hai", "yes but no peanuts"])(
    "takes the dish out: %s", async (message) => {
      const { say, cart, orders } = await withDish(PEANUT);
      await say("checkout"); // a preview is waiting for a yes
      expect(await say(message)).toContain("contains peanut");
      expect(await cart()).toEqual([]);
      await say("yes");
      expect(await orders()).toEqual([]);
    },
  );
  it("still does the rest of what the message asks", async () => {
    const { say, cart } = await withDish(PEANUT);
    const reply = await say("I am allergic to peanuts, add a masala dosa");
    expect(reply).toContain("contains peanut");
    expect(reply).toContain("Shall I place it?");
    expect((await cart()).join()).toMatch(/^Masala Dosa/);
  });
  it("keeps the safe dishes, and needs a new preview before ordering them", async () => {
    const { user, dish, say, cart, orders } = await withDish(PEANUT);
    const safe = await findDish(`d.restaurant_id = '${dish.restaurant_id}' AND NOT ${PEANUT}`);
    await addToCart(user, { dish_id: safe.id });
    await say("checkout");
    await say("I am allergic to peanuts");
    expect(await cart()).toEqual([safe.name]);
    expect(await say("yes")).toContain("Shall I place it?");
    expect(await orders()).toEqual([]);
  });
  it("applies to a diet as well, and to a profile changed in between", async () => {
    const meat = await withDish("d.veg_type = 'nonveg'");
    expect(await meat.say("I am vegetarian, show my cart")).toContain("does not fit a veg diet");
    expect(await meat.cart()).toEqual([]);

    const nuts = await withDish(PEANUT);
    const user = await updateProfile(nuts.user.id, { allergens: ["peanut"] });
    expect(await talk(user).say("checkout")).toContain("contains peanut");
  });
  it("says so when the dataset can't check the allergen", async () => {
    const { user, say, cart } = await withDish("d.name LIKE 'Idli%'");
    expect(await say("I am allergic to mustard, show my cart")).toContain("don't label mustard");
    expect(await cart()).toHaveLength(1);
    const events: GenieEvent[] = [];
    await runGenie(user, "checkout", (event) => events.push(event), "rules");
    expect(events.find((e) => e.type === "preview")).toMatchObject({ preview: { warnings: [expect.stringContaining("mustard")] } });
  });
  it("warns when a change goes over the price asked for", async () => {
    const { say } = talk(await newUser());
    await say("masala dosa under 300");
    expect(await say("make it 3")).toMatch(/is over the ₹300 you asked for/);
  });
});

describe("a new chat", () => {
  it("offers what the profile doesn't have, then forgets it and keeps the cart", async () => {
    const { user, say, cart } = await withDish("d.name LIKE 'Idli%'", { allergens: ["egg"] });
    await say("I am vegetarian, and allergic to eggs and peanuts");
    expect(chatLimits(user, (await loadConversation(user.id)).state)).toEqual({ allergens: ["peanut"], diet: "veg" });
    await resetConversation(user.id);
    expect(chatLimits(user, (await loadConversation(user.id)).state)).toEqual({ allergens: [], diet: null });
    expect(await cart()).toHaveLength(1);
  });
});

describe("reading allergies", () => {
  it.each([
    ["I'm allergic to kiwi", ["kiwi"]], ["allergic to seafood", ["shellfish", "fish"]], ["no peanuts or mustard", ["peanut", "mustard"]],
    ["I am not allergic to peanuts", []], ["masala dosa", []],
  ])("%s", (text, avoid) => expect(understand(text).avoid).toEqual(avoid));
});

describe("not vegetarian", () => {
  it.each(["I am not vegetarian", "I'm not a pure vegetarian", "I am no longer vegetarian", "I'm not veg", "main vegetarian nahi hoon"])("%s", (text) => {
    expect(understand(text)).toMatchObject({ vegOnly: false, notVeg: true, unknownFood: [] });
  });
  it.each(["I am vegetarian", "not vegan but vegetarian", "pure veg please", "main shakahari hoon"])("%s is still vegetarian", (text) => {
    expect(understand(text).vegOnly).toBe(true);
  });
  it("takes back a diet said in the chat, but never the one in the profile", async () => {
    const eatsAll = talk(await newUser());
    await eatsAll.say("I am vegetarian");
    await eatsAll.say("sorry, I am not vegetarian");
    await eatsAll.say("butter chicken"); // from another kitchen, so Genie asks first
    await eatsAll.say("yes");
    expect((await eatsAll.cart()).join()).toContain("Butter Chicken");

    const veg = talk(await newUser({ diet: "veg" }));
    await veg.say("I am not vegetarian, I want butter chicken");
    expect(await veg.cart()).toEqual([]);
  });
});

describe("cancelling", () => {
  it.each(["cancel my order", "please cancel it", "can you cancel my order?", "I don't want it anymore, cancel my order", "I do not want this order cancel it", "I want it cancelled", "order cancel kar do", "cancel kar do nahi chahiye"])(
    "%s is a request", (text) => expect(understand(text).action).toBe("cancel"));
  it.each(["please don't cancel my order", "please don’t cancel my order", "do not cancel", "I don't want to cancel", "never cancel my order", "cancel mat karo", "order cancel mat karna", "cancel nahi karna hai"])(
    "%s is a refusal", (text) => expect(understand(text).action).toBe("keep_order"));
  it.each(["can I still cancel it?", "is it too late to cancel?", "can it be cancelled", "how do I cancel?", "what if I cancel now", "kya cancel ho sakta hai", "I can't cancel?", "did you cancel my order?"])(
    "%s is a question", (text) => expect(understand(text).action).toBe("may_cancel"));
  it("changes nothing for a refusal or a question", async () => {
    const { say, orders } = await withDish("d.name LIKE 'Idli%'");
    await say("checkout");
    await say("yes");
    expect(await say("please don't cancel my order")).toContain("haven't cancelled");
    expect(await say("cancel mat karo")).toContain("cancel nahi kiya");
    expect(await say("can I still cancel it?")).toContain("you still can");
    expect(await orders()).not.toContain("CANCELLED");
    await say("cancel my order");
    expect(await orders()).toEqual(["CANCELLED"]);
  });
});

describe("an allergy said after the order is placed", () => {
  const ordered = async () => {
    const chat = await withDish(PEANUT);
    await chat.say("checkout");
    await chat.say("yes");
    return chat;
  };
  /** Moves the order's plan back, as if this many seconds had passed. */
  const wait = (user: User, seconds: number) =>
    query(`UPDATE orders SET timeline = (SELECT jsonb_agg(jsonb_set(s, '{at}', to_jsonb(to_char((s->>'at')::timestamptz AT TIME ZONE 'UTC' - make_interval(secs => $2), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))) FROM jsonb_array_elements(timeline) s) WHERE user_id = $1`, [user.id, seconds]);

  it("warns, and cancels only after a yes", async () => {
    const { say, orders } = await ordered();
    expect(await say("I am allergic to peanuts, show my cart")).toMatch(/contains peanut.*Shall I cancel it\?/);
    expect(await orders()).toEqual(["PLACED"]);
    expect(await say("yes")).toContain("cancelled");
    expect(await orders()).toEqual(["CANCELLED"]);
  });
  it.each(["Yes, cancel it", "haan"])("takes %s as a yes", async (answer) => {
    const { say, orders } = await ordered();
    await say("I am allergic to peanuts");
    await say(answer);
    expect(await orders()).toEqual(["CANCELLED"]);
  });
  it("keeps the order after a no, and forgets the question when the talk moves on", async () => {
    const { say, orders } = await ordered();
    await say("I am allergic to peanuts");
    expect(await say("No, keep it")).toContain("leave the order");
    await say("mujhe peanut allergy hai");
    await say("hello");
    await say("yes");
    expect(await orders()).toEqual(["PLACED"]);
  });
  it("says it is too late, and not to eat it", async () => {
    const { user, say, orders } = await ordered();
    await wait(user, 70);
    expect(await say("I am allergic to peanuts")).toMatch(/contains peanut.*too late to cancel.*don't eat it/);
    await say("yes");
    expect(await orders()).not.toContain("CANCELLED");
    await wait(user, 100);
    expect(await say("I am allergic to peanuts")).toMatch(/last order had.*medical help/);
  });
  it("is quiet about an order that is safe", async () => {
    const { say } = await withDish("d.name LIKE 'Idli%'");
    await say("checkout");
    await say("yes");
    expect(await say("I am allergic to peanuts, show my cart")).not.toContain("contains");
  });
});
