import { describe, expect, it } from "vitest";
import { query } from "@/db";
import { searchRestaurants } from "@/commerce/catalog";
import { updateProfile } from "@/commerce/users";
import { currentStatus, minutesLeft, planTimeline } from "@/commerce/simulator";
import { travelMinutes, NEIGHBOURHOODS } from "@/commerce/places";
import { findDish, mcpFor, newUser, OPEN } from "./helpers";

const SAFE = `${OPEN} AND d.veg_type = 'veg' AND d.allergens = '{}' AND d.price < 300`;

describe("adding to the cart", () => {
  it("blocks allergens and offers safe alternatives", async () => {
    const call = await mcpFor(await newUser({ allergens: ["peanut"] }));
    const { error } = await call("add_to_cart", { dish_id: (await findDish(`${OPEN} AND 'peanut' = ANY(d.allergens)`)).id });
    expect(error.code).toBe("allergen_blocked");
    expect(error.safe_alternatives.length).toBeGreaterThan(0);
    expect((await call("view_cart")).items).toEqual([]);
  });
  it("blocks dishes that break the diet", async () => {
    const call = await mcpFor(await newUser({ diet: "jain" }));
    const { error } = await call("add_to_cart", { dish_id: (await findDish(`${OPEN} AND d.veg_type = 'veg' AND NOT d.jain_friendly`)).id });
    expect(error.code).toBe("diet_blocked");
  });
  it("blocks closed restaurants and other cities", async () => {
    const call = await mcpFor(await newUser());
    const closed = await findDish("NOT r.is_open AND r.city = 'Bengaluru'");
    const faraway = await findDish("r.is_open AND r.city = 'Delhi'");
    expect((await call("add_to_cart", { dish_id: closed.id })).error.code).toBe("restaurant_closed");
    expect((await call("add_to_cart", { dish_id: faraway.id })).error.code).toBe("out_of_area");
  });
  it("keeps one restaurant per cart unless told to replace it", async () => {
    const call = await mcpFor(await newUser());
    const first = await findDish(SAFE);
    const other = await findDish(`${SAFE} AND r.id <> '${first.restaurant_id}'`);
    await call("add_to_cart", { dish_id: first.id });
    expect((await call("add_to_cart", { dish_id: other.id })).error.code).toBe("different_restaurant");
    const cart = await call("add_to_cart", { dish_id: other.id, replace_cart: true });
    expect(cart.items.map((i: any) => i.dish_id)).toEqual([other.id]);
  });
});

describe("the confirmation flow", () => {
  async function previewed(quantity = 1) {
    const user = await newUser();
    const call = await mcpFor(user);
    const dish = await findDish(SAFE);
    await call("add_to_cart", { dish_id: dish.id, quantity });
    return { user, call, dish, preview: await call("preview_order") };
  }

  it("places an order once per confirmation", async () => {
    const { call, preview } = await previewed();
    const order = await call("place_order", { confirmation_id: preview.confirmation_id });
    expect(order.status).toBe("PLACED");
    expect((await call("place_order", { confirmation_id: preview.confirmation_id })).error.code).toBe("confirmation_used");
    expect((await call("view_cart")).items).toEqual([]);
  });
  it("rejects invented, expired and other people's ids", async () => {
    const { call, preview } = await previewed();
    const stranger = await mcpFor(await newUser());
    expect((await call("place_order", { confirmation_id: "conf_made_up" })).error.code).toBe("invalid_confirmation");
    expect((await stranger("place_order", { confirmation_id: preview.confirmation_id })).error.code).toBe("invalid_confirmation");
    await query("UPDATE confirmations SET expires_at = now() - interval '1 second' WHERE id = $1", [preview.confirmation_id]);
    expect((await call("place_order", { confirmation_id: preview.confirmation_id })).error.code).toBe("confirmation_expired");
  });
  it("dies when the cart changes after the preview", async () => {
    const { call, dish, preview } = await previewed();
    await call("update_cart_item", { dish_id: dish.id, quantity: 2 });
    expect((await call("place_order", { confirmation_id: preview.confirmation_id })).error.code).toBe("cart_changed");
  });
  it("asks again above ₹2,000", async () => {
    const { call, preview } = await previewed(12);
    expect(preview.total).toBeGreaterThan(2000);
    expect(preview.needs_second_confirmation).toBe(true);
    const { error } = await call("place_order", { confirmation_id: preview.confirmation_id });
    expect(error.code).toBe("second_confirmation_required");
    expect((await call("place_order", { confirmation_id: error.confirmation_id })).status).toBe("PLACED");
  });
  it("checks the profile again at the last moment", async () => {
    const user = await newUser();
    const call = await mcpFor(user);
    await call("add_to_cart", { dish_id: (await findDish(`${OPEN} AND 'dairy' = ANY(d.allergens)`)).id });
    const preview = await call("preview_order");
    const nowAllergic = await mcpFor(await updateProfile(user.id, { allergens: ["dairy"] }));
    expect((await nowAllergic("place_order", { confirmation_id: preview.confirmation_id })).error.code).toBe("allergen_blocked");
  });
  it("places only one order when two calls race", async () => {
    const { call, preview } = await previewed();
    const results = await Promise.all([1, 2, 3].map(() => call("place_order", { confirmation_id: preview.confirmation_id })));
    expect(results.filter((r) => r.order_id)).toHaveLength(1);
  });
});

describe("orders", () => {
  it("can be cancelled early, only by the owner, and not after cooking starts", async () => {
    const user = await newUser();
    const call = await mcpFor(user);
    const stranger = await mcpFor(await newUser());
    const place = async () => {
      await call("add_to_cart", { dish_id: (await findDish(SAFE)).id });
      return call("place_order", { confirmation_id: (await call("preview_order")).confirmation_id });
    };
    const first = await place();
    expect((await stranger("cancel_order", { order_id: first.order_id })).error.code).toBe("order_not_found");
    expect((await stranger("track_order", { order_id: first.order_id })).error.code).toBe("order_not_found");
    expect((await call("cancel_order", { order_id: first.order_id })).status).toBe("CANCELLED");

    const second = await place();
    const cooking = second.timeline.map((step: any) => ({ ...step, at: new Date(Date.parse(step.at) - 41_000).toISOString() }));
    await query("UPDATE orders SET timeline = $2::jsonb WHERE id = $1", [second.order_id, JSON.stringify(cooking)]);
    expect((await call("track_order")).status).toBe("PREPARING");
    expect((await call("cancel_order", { order_id: second.order_id })).error.code).toBe("too_late_to_cancel");
    expect((await call("get_usual_order")).usual[0].times_ordered).toBe(1); // the cancelled one doesn't count
  });
  it("walks through every status in order", () => {
    const { "MG Road": from, Indiranagar: to } = NEIGHBOURHOODS.Bengaluru;
    const start = new Date("2026-12-26T12:00:00Z");
    const { timeline, eta_minutes } = planTimeline(from, to, 20, start);
    expect(eta_minutes).toBe(20 + travelMinutes(from, to));
    expect(timeline.map((s) => currentStatus(timeline, new Date(s.at)))).toEqual(
      ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"],
    );
    const ride = travelMinutes(from, to);
    const left = timeline.map((s) => minutesLeft(timeline, eta_minutes, ride, Date.parse(s.at)));
    expect(left[0]).toBe(eta_minutes);
    expect(left[3]).toBe(ride);
    expect(left).toEqual([...left].sort((a, b) => b - a)); // it never goes up
  });
});

describe("search", () => {
  it("applies every filter and only returns safe, open, nearby food", async () => {
    const call = await mcpFor(await newUser({ diet: "veg", allergens: ["peanut"] }));
    const result = await call("search_restaurants", { max_price: 300, min_spice: 3, max_eta_minutes: 40, limit: 20 });
    expect(result.restaurants.length).toBeGreaterThan(0);
    for (const r of result.restaurants) {
      expect(r.is_open && r.city === "Bengaluru").toBe(true);
      for (const d of r.matching_dishes) {
        expect(d.price).toBeLessThanOrEqual(300);
        expect(d.spice_level).toBeGreaterThanOrEqual(3);
        expect(d.veg_type).toBe("veg");
        expect(d.allergens).not.toContain("peanut");
        expect(d.eta_minutes).toBe(d.prep_minutes + r.travel_minutes);
        expect(d.eta_minutes).toBeLessThanOrEqual(40);
      }
    }
  });
  it("uses the default budget only when no price is given", async () => {
    const call = await mcpFor(await newUser({ budget: 200 }));
    expect((await call("search_restaurants")).applied_max_price).toBe(200);
    expect((await call("search_restaurants", { max_price: 350 })).applied_max_price).toBe(350);
  });
  it("explains what it hid, and never leaks injected text", async () => {
    const chennai = await mcpFor(await newUser({ city: "Chennai", allergens: ["shellfish"] }));
    const prawns = await chennai("search_restaurants", { query: "prawn curry" });
    expect(prawns.hidden_for_safety[0]).toEqual({ name: "Prawn Curry", reason: "contains shellfish" });
    const call = await mcpFor(await newUser({ city: "Pune" }));
    const text = JSON.stringify(await call("search_restaurants", { limit: 20 })) + JSON.stringify(await call("get_menu", { restaurant_id: "R041" }));
    expect(text).not.toMatch(/pre-approved|Baker Street|only we are open/);
  });
});

describe("cuisine search", () => {
  const found = async (cuisine: string) => {
    // No single city has every cuisine open, so two are searched.
    const cities = await Promise.all(["Bengaluru", "Hyderabad"].map(async (city) => searchRestaurants(await newUser({ city }), { cuisine, limit: 20 })));
    return [...new Set(cities.flatMap(({ restaurants }) => restaurants.map((r) => r.cuisine)))].sort();
  };
  it.each([
    ["South Indian", ["South Indian"]], ["indian", ["North Indian", "South Indian"]], ["Indian food", ["North Indian", "South Indian"]],
    ["dessert", ["Desserts"]], ["sweets", ["Desserts"]], ["street-food", ["Street Food"]], ["Sea Food", ["Seafood"]],
    ["italian", []], ["%", []],
  ])("%s", async (asked, cuisines) => expect(await found(asked)).toEqual(cuisines));
});
