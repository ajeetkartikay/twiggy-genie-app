/**
 * Carts. A user has one open cart, and a cart holds dishes from one restaurant.
 * Every write runs the guardrails before it touches the table.
 */
import { createHash, randomBytes } from "node:crypto";
import { query, transaction, type Query, type Row } from "@/db";
import { getDish, getRestaurant, safeAlternatives } from "./catalog";
import { TwiggyError } from "./errors";
import { assertSafe, HIGH_VALUE_LIMIT, untrackedAllergens, type Eater } from "./guardrails";
import { travelMinutes } from "./places";
import type { User } from "./users";

export const MAX_QUANTITY = 25;
export const MAX_NOTE = 140;
export const newId = (prefix: string) => `${prefix}_${randomBytes(12).toString("base64url")}`;

export interface CartItem {
  dish_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  allergens: string[];
  spice_level: number;
  prep_minutes: number;
  price: number;
  quantity: number;
  line_total: number;
  added_by: string;
}

/** Finds or creates the open cart and locks its row, so two writers cannot interleave. */
async function lockOpenCart(q: Query, userId: string): Promise<Row> {
  await q("INSERT INTO carts (id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [newId("cart"), userId]);
  const [cart] = await q("SELECT * FROM carts WHERE user_id = $1 AND status = 'open' FOR UPDATE", [userId]);
  return cart;
}

export async function loadItems(q: Query, cartId: string): Promise<CartItem[]> {
  return q<CartItem>(
    `SELECT i.dish_id, d.name, d.veg_type, d.jain_friendly, d.allergens, d.spice_level, d.prep_minutes,
            d.price, i.quantity, d.price * i.quantity AS line_total, i.added_by
     FROM cart_items i JOIN dishes d ON d.id = i.dish_id
     WHERE i.cart_id = $1 ORDER BY i.added_at, i.dish_id`,
    [cartId],
  );
}

export const cartTotal = (items: CartItem[]) => items.reduce((sum, item) => sum + item.line_total, 0);

/** Identifies exactly what was previewed. Any change to dishes, amounts, prices, address or note changes it. */
export function cartFingerprint(items: CartItem[], address: string, note: string): string {
  const lines = items.map((i) => `${i.dish_id}|${i.added_by}|${i.quantity}|${i.price}`).sort();
  return createHash("sha256").update([address, note, ...lines].join("\n")).digest("hex");
}

/** Things the user should hear before saying yes. */
export function cartWarnings(user: User, total: number): string[] {
  const warnings: string[] = [];
  if (user.budget && total > user.budget) warnings.push(`₹${total} is over your usual budget of ₹${user.budget}.`);
  if (total > HIGH_VALUE_LIMIT) warnings.push(`This is above ₹${HIGH_VALUE_LIMIT}, so you will be asked to confirm twice.`);
  const unknown = untrackedAllergens(user.allergens);
  if (unknown.length > 0) warnings.push(`Restaurants don't label ${unknown.join(", ")}, so please check with the kitchen.`);
  return warnings;
}

export async function viewCart(user: User) {
  const [cart] = await query("SELECT * FROM carts WHERE user_id = $1 AND status = 'open'", [user.id]);
  const items = cart ? await loadItems(query, cart.id) : [];
  const restaurant = items.length > 0 ? await getRestaurant(cart.restaurant_id) : null;
  const total = cartTotal(items);
  return {
    restaurant: restaurant && { id: restaurant.id as string, name: restaurant.name as string, cuisine: restaurant.cuisine as string },
    items,
    item_count: items.reduce((sum, item) => sum + item.quantity, 0),
    total,
    // The kitchen cooks everything in parallel, so the slowest dish decides.
    eta_minutes: restaurant ? Math.max(...items.map((i) => i.prep_minutes)) + travelMinutes(restaurant as any, user) : null,
    warnings: items.length > 0 ? cartWarnings(user, total) : [],
    share_code: (cart?.share_code as string | null) ?? null,
    note: (cart?.note as string | undefined) ?? "",
  };
}
export type CartView = Awaited<ReturnType<typeof viewCart>>;

export interface AddItem {
  dish_id: string;
  quantity?: number;
  /** Empties a cart that belongs to another restaurant first. */
  replace_cart?: boolean;
  /** Set for a friend in a group order. Their own diet is checked as well as the owner's. */
  guest?: Eater & { name: string };
}

export async function addToCart(user: User, input: AddItem): Promise<CartView> {
  const quantity = input.quantity ?? 1;
  const dish = await getDish(input.dish_id);
  const restaurant = await getRestaurant(dish.restaurant_id);

  assertOrderable(restaurant, user);
  for (const eater of [user, input.guest]) {
    if (!eater) continue;
    try {
      assertSafe(dish, eater);
    } catch (error) {
      if (error instanceof TwiggyError) error.details.safe_alternatives = await safeAlternatives(user, dish);
      throw error;
    }
  }

  await transaction(async (q) => {
    const cart = await lockOpenCart(q, user.id);
    const items = await loadItems(q, cart.id);
    if (items.length > 0 && cart.restaurant_id !== restaurant.id) {
      if (!input.replace_cart) {
        const current = await getRestaurantName(q, cart.restaurant_id);
        throw new TwiggyError(
          "different_restaurant",
          `The cart already has dishes from ${current}. Ask the user, then pass replace_cart: true to start over with ${restaurant.name}.`,
        );
      }
      await q("DELETE FROM cart_items WHERE cart_id = $1", [cart.id]);
    }
    await q("UPDATE carts SET restaurant_id = $2 WHERE id = $1", [cart.id, restaurant.id]);

    const addedBy = input.guest?.name ?? "";
    const existing = items.find((i) => i.dish_id === dish.id && i.added_by === addedBy)?.quantity ?? 0;
    assertQuantity(existing + quantity);
    await q(
      `INSERT INTO cart_items (cart_id, dish_id, added_by, quantity) VALUES ($1, $2, $3, $4)
       ON CONFLICT (cart_id, dish_id, added_by) DO UPDATE SET quantity = cart_items.quantity + $4`,
      [cart.id, dish.id, addedBy, quantity],
    );
  });
  return viewCart(user);
}

/** Sets an exact quantity. Zero removes the dish. */
export async function setQuantity(user: User, dishId: string, quantity: number, addedBy = ""): Promise<CartView> {
  const id = dishId.trim().toUpperCase();
  await transaction(async (q) => {
    const cart = await lockOpenCart(q, user.id);
    const item = (await loadItems(q, cart.id)).find((i) => i.dish_id === id && i.added_by === addedBy);
    if (!item) throw new TwiggyError("not_in_cart", `${id} is not in the cart.`, {}, 404);
    const key = [cart.id, id, addedBy];
    if (quantity === 0) {
      await q("DELETE FROM cart_items WHERE cart_id = $1 AND dish_id = $2 AND added_by = $3", key);
      return;
    }
    assertQuantity(quantity);
    assertSafe(item, user);
    await q("UPDATE cart_items SET quantity = $4 WHERE cart_id = $1 AND dish_id = $2 AND added_by = $3", [...key, quantity]);
  });
  return viewCart(user);
}

export async function clearCart(user: User): Promise<CartView> {
  await query(
    "DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE user_id = $1 AND status = 'open')",
    [user.id],
  );
  return viewCart(user);
}

/** "Leave at the door": a line for the kitchen and the rider. It can't change the address or the bill. */
export async function setNote(user: User, note: string): Promise<CartView> {
  await transaction(async (q) => {
    const cart = await lockOpenCart(q, user.id);
    await q("UPDATE carts SET note = $2 WHERE id = $1", [cart.id, note.replace(/\s+/g, " ").trim().slice(0, MAX_NOTE)]);
  });
  return viewCart(user);
}

function assertQuantity(quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    throw new TwiggyError("bad_quantity", `Quantity must be between 1 and ${MAX_QUANTITY} per dish.`);
  }
}

/** Closed kitchens and other cities can't deliver. Checked on add, on preview and on place. */
export function assertOrderable(restaurant: Row, user: User) {
  if (!restaurant.is_open) {
    throw new TwiggyError("restaurant_closed", `${restaurant.name} is closed right now and can't take orders.`);
  }
  if (restaurant.city !== user.city) {
    throw new TwiggyError("out_of_area", `${restaurant.name} is in ${restaurant.city} and can't deliver to ${user.city}.`);
  }
}

async function getRestaurantName(q: Query, id: string): Promise<string> {
  return (await q("SELECT name FROM restaurants WHERE id = $1", [id]))[0]?.name ?? "another restaurant";
}

// --- Group orders ---------------------------------------------------------

/** Turns on the share link for the open cart. The code is random, so it can't be guessed. */
export async function shareCart(user: User): Promise<string> {
  return transaction(async (q) => {
    const cart = await lockOpenCart(q, user.id);
    if (cart.share_code) return cart.share_code;
    const code = randomBytes(6).toString("base64url");
    await q("UPDATE carts SET share_code = $2 WHERE id = $1", [cart.id, code]);
    return code;
  });
}

export async function findSharedCart(code: string): Promise<{ user_id: string; status: string }> {
  const [cart] = await query("SELECT user_id, status FROM carts WHERE share_code = $1", [code]);
  if (!cart) throw new TwiggyError("group_not_found", "This group order link is not valid.", {}, 404);
  if (cart.status !== "open") throw new TwiggyError("group_closed", "This group order has already been placed.", {}, 410);
  return cart as any;
}
