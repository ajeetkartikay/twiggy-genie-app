/**
 * Preview, place, track and cancel.
 *
 * place_order cannot succeed without a confirmation id, because the id is the only way
 * to find out which cart and which total to order. preview_order is the only function
 * that creates one. Each id works once, expires, and dies if the cart changes.
 */
import { query, transaction, type Query, type Row } from "@/db";
import {
  assertOrderable, cartFingerprint, cartTotal, cartWarnings, loadItems, newId, viewCart, type CartItem,
} from "./cart";
import { getRestaurant } from "./catalog";
import { TwiggyError } from "./errors";
import { assertSafe, HIGH_VALUE_LIMIT } from "./guardrails";
import { travelMinutes } from "./places";
import { currentStatus, minutesLeft, planTimeline, type OrderStatus, type TimelineStep } from "./simulator";
import type { User } from "./users";

const CONFIRMATION_MINUTES = 10;

/** Runs every rule again, since a profile or a restaurant can change after a dish was added. */
async function assertCartIsValid(q: Query, user: User, items: CartItem[], restaurantId: string) {
  if (items.length === 0) throw new TwiggyError("empty_cart", "The cart is empty. Add a dish first.");
  assertOrderable(await getRestaurant(restaurantId, q), user);
  for (const item of items) assertSafe(item, user, { dish_id: item.dish_id });
}

async function createConfirmation(q: Query, user: User, cart: Row, items: CartItem[], stage: 1 | 2) {
  const [row] = await q(
    `INSERT INTO confirmations (id, user_id, cart_id, fingerprint, total, stage, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, expires_at`,
    [
      newId("conf"), user.id, cart.id, cartFingerprint(items, user.address, cart.note), cartTotal(items), stage,
      new Date(Date.now() + CONFIRMATION_MINUTES * 60_000),
    ],
  );
  return { confirmation_id: row.id as string, expires_at: new Date(row.expires_at).toISOString() };
}

export async function previewOrder(user: User) {
  const view = await viewCart(user);
  const [cart] = await query("SELECT id, restaurant_id, note FROM carts WHERE user_id = $1 AND status = 'open'", [user.id]);
  await assertCartIsValid(query, user, view.items, cart?.restaurant_id);
  const confirmation = await createConfirmation(query, user, cart, view.items, 1);
  return {
    ...confirmation,
    restaurant: view.restaurant!,
    items: view.items,
    total: view.total,
    eta_minutes: view.eta_minutes!,
    deliver_to: user.address,
    note: cart.note as string,
    needs_second_confirmation: view.total > HIGH_VALUE_LIMIT,
    warnings: cartWarnings(user, view.total),
    next_step: "Show this to the user. Call place_order with the confirmation_id only after they say yes.",
  };
}
export type Preview = Awaited<ReturnType<typeof previewOrder>>;

export async function placeOrder(user: User, confirmationId: string) {
  const outcome = await transaction(async (q) => {
    const [confirmation] = await q("SELECT * FROM confirmations WHERE id = $1 AND user_id = $2 FOR UPDATE", [confirmationId, user.id]);
    if (!confirmation) throw new TwiggyError("invalid_confirmation", "That confirmation id is not valid. Call preview_order first.");
    if (confirmation.used_at) throw new TwiggyError("confirmation_used", "That confirmation id was already used. Call preview_order again.");
    if (new Date(confirmation.expires_at) < new Date()) {
      throw new TwiggyError("confirmation_expired", "That confirmation has expired. Call preview_order again.");
    }

    const [cart] = await q("SELECT * FROM carts WHERE id = $1 AND status = 'open' FOR UPDATE", [confirmation.cart_id]);
    const items = cart ? await loadItems(q, cart.id) : [];
    if (!cart || cartFingerprint(items, user.address, cart.note) !== confirmation.fingerprint) {
      throw new TwiggyError("cart_changed", "The cart changed after the preview. Call preview_order again.");
    }
    await assertCartIsValid(q, user, items, cart.restaurant_id);
    await q("UPDATE confirmations SET used_at = now() WHERE id = $1", [confirmationId]);

    // Above the limit, the first id only buys a second question.
    if (confirmation.total > HIGH_VALUE_LIMIT && confirmation.stage === 1) {
      return { again: await createConfirmation(q, user, cart, items, 2), total: confirmation.total as number };
    }

    const restaurant = (await q("SELECT * FROM restaurants WHERE id = $1", [cart.restaurant_id]))[0];
    const prep = Math.max(...items.map((item) => item.prep_minutes));
    const { timeline, eta_minutes } = planTimeline(restaurant as any, user, prep);
    const orderId = newId("ord");
    await q(
      `INSERT INTO orders (id, user_id, restaurant_id, confirmation_id, total, eta_minutes, address, status, timeline, drop_lat, drop_lng, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'PLACED', $8::jsonb, $9, $10, $11)`,
      [orderId, user.id, restaurant.id, confirmationId, confirmation.total, eta_minutes, user.address, JSON.stringify(timeline), user.lat, user.lng, cart.note],
    );
    for (const item of items) {
      await q(
        "INSERT INTO order_items (order_id, dish_id, name, price, quantity, added_by) VALUES ($1, $2, $3, $4, $5, $6)",
        [orderId, item.dish_id, item.name, item.price, item.quantity, item.added_by],
      );
    }
    await q("UPDATE carts SET status = 'ordered' WHERE id = $1", [cart.id]);
    return { orderId };
  });

  // Thrown after the commit, so the second confirmation id is really saved.
  if ("again" in outcome) {
    throw new TwiggyError(
      "second_confirmation_required",
      `₹${outcome.total} is above ₹${HIGH_VALUE_LIMIT}. Ask the user once more, then call place_order with the new confirmation_id.`,
      { ...outcome.again, total: outcome.total },
    );
  }
  return trackOrder(user, outcome.orderId);
}

/** Moves the stored status forward to where the simulator says it should be now. */
async function syncStatus(q: Query, order: Row): Promise<OrderStatus> {
  if (order.status === "CANCELLED") return "CANCELLED";
  const status = currentStatus(order.timeline, new Date());
  if (status !== order.status) {
    await q("UPDATE orders SET status = $2 WHERE id = $1 AND status <> 'CANCELLED'", [order.id, status]);
  }
  return status;
}

/** Tracks one order, or the latest one when no id is given. */
export async function trackOrder(user: User, orderId?: string) {
  const [order] = await query(
    `SELECT o.*, r.name AS restaurant_name, r.lat, r.lng, v.food AS rated
     FROM orders o JOIN restaurants r ON r.id = o.restaurant_id LEFT JOIN reviews v ON v.order_id = o.id
     WHERE o.user_id = $1 AND ($2::text IS NULL OR o.id = $2) ORDER BY o.placed_at DESC LIMIT 1`,
    [user.id, orderId ?? null],
  );
  if (!order) throw new TwiggyError("order_not_found", orderId ? `You have no order ${orderId}.` : "You have no orders yet.", {}, 404);
  const status = await syncStatus(query, order);
  const timeline = order.timeline as TimelineStep[];
  const ride = travelMinutes({ lat: order.lat, lng: order.lng }, { lat: order.drop_lat ?? user.lat, lng: order.drop_lng ?? user.lng });
  return {
    order_id: order.id as string,
    status,
    restaurant: { id: order.restaurant_id as string, name: order.restaurant_name as string },
    items: await query<{ dish_id: string; name: string; price: number; quantity: number; added_by: string }>(
      "SELECT dish_id, name, price, quantity, added_by FROM order_items WHERE order_id = $1", [order.id],
    ),
    total: order.total as number,
    deliver_to: order.address as string,
    placed_at: new Date(order.placed_at).toISOString(),
    eta_minutes: order.eta_minutes as number,
    minutes_left: status === "DELIVERED" || status === "CANCELLED" ? 0 : minutesLeft(timeline, order.eta_minutes, ride),
    can_cancel: status === "PLACED" || status === "ACCEPTED",
    note: order.note as string,
    rating: (order.rated as number | null) ?? null,
    timeline,
  };
}
export type TrackedOrder = Awaited<ReturnType<typeof trackOrder>>;

export async function cancelOrder(user: User, orderId: string) {
  await transaction(async (q) => {
    const [order] = await q("SELECT * FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE", [orderId, user.id]);
    if (!order) throw new TwiggyError("order_not_found", `You have no order ${orderId}.`, {}, 404);
    const status = await syncStatus(q, order);
    if (status !== "PLACED" && status !== "ACCEPTED") {
      const reason = status === "CANCELLED" ? "it is already cancelled" : "the kitchen has already started";
      throw new TwiggyError("too_late_to_cancel", `Order ${orderId} can't be cancelled because ${reason}.`, { status });
    }
    await q("UPDATE orders SET status = 'CANCELLED' WHERE id = $1", [orderId]);
  });
  return trackOrder(user, orderId);
}

/** Finished and running orders, newest first, for the profile page. */
export async function orderHistory(user: User, limit = 20) {
  const orders = await query(
    `SELECT o.id, o.status, o.timeline, o.total, o.placed_at, o.address, r.name AS restaurant, v.food AS rated,
            (SELECT jsonb_agg(jsonb_build_object('dish_id', i.dish_id, 'name', i.name, 'quantity', i.quantity)) FROM order_items i WHERE i.order_id = o.id) AS items
     FROM orders o JOIN restaurants r ON r.id = o.restaurant_id LEFT JOIN reviews v ON v.order_id = o.id
     WHERE o.user_id = $1 ORDER BY o.placed_at DESC LIMIT $2`,
    [user.id, limit],
  );
  return orders.map((o) => ({
    order_id: o.id as string,
    status: o.status === "CANCELLED" ? ("CANCELLED" as const) : currentStatus(o.timeline, new Date()),
    restaurant: o.restaurant as string,
    items: o.items as { dish_id: string; name: string; quantity: number }[],
    rating: (o.rated as number | null) ?? null,
    total: o.total as number,
    placed_at: new Date(o.placed_at).toISOString(),
    deliver_to: o.address as string,
  }));
}
export type PastOrder = Awaited<ReturnType<typeof orderHistory>>[number];

/** Preference memory: what this user orders most, optionally from one restaurant. */
export async function usualOrder(user: User, restaurantName?: string) {
  const rows = await query(
    `SELECT i.dish_id, d.name, d.price, r.id AS restaurant_id, r.name AS restaurant, r.is_open, r.city,
            count(DISTINCT o.id)::int AS times_ordered, round(avg(i.quantity))::int AS usual_quantity
     FROM orders o JOIN order_items i ON i.order_id = o.id
     JOIN dishes d ON d.id = i.dish_id JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.user_id = $1 AND o.status <> 'CANCELLED' AND i.added_by = ''
       AND ($2::text IS NULL OR r.name ILIKE '%' || $2 || '%')
     GROUP BY i.dish_id, d.name, d.price, r.id, r.name, r.is_open, r.city
     ORDER BY times_ordered DESC, max(o.placed_at) DESC LIMIT 5`,
    [user.id, restaurantName ?? null],
  );
  return {
    usual: rows.map(({ is_open, city, ...row }) => ({ ...row, available_now: is_open && city === user.city })) as {
      dish_id: string; name: string; price: number; restaurant_id: string; restaurant: string;
      times_ordered: number; usual_quantity: number; available_now: boolean;
    }[],
  };
}
