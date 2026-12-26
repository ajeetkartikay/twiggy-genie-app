/**
 * Reviews and favourites.
 *
 * Only a delivered order can be reviewed, once, by the person who placed it. Reviewing
 * again edits the first review. A comment is text from a stranger, so people can read it
 * in the web app, but no MCP tool returns it and no model ever sees it.
 */
import { query } from "@/db";
import { getRestaurant } from "./catalog";
import { TwiggyError } from "./errors";
import { trackOrder } from "./orders";
import { REVIEW_TAGS } from "./review-tags";
import type { User } from "./users";

export interface ReviewInput { food: number; delivery?: number; tags?: string[]; comment?: string }

export async function reviewOrder(user: User, input: ReviewInput & { order_id?: string }) {
  const order = await trackOrder(user, input.order_id); // also proves that the order is theirs
  if (order.status !== "DELIVERED") {
    const reason = order.status === "CANCELLED" ? "it was cancelled" : "it hasn't arrived yet";
    throw new TwiggyError("not_delivered", `This order can't be rated because ${reason}.`, { status: order.status });
  }
  const tags = (input.tags ?? []).filter((tag) => REVIEW_TAGS.includes(tag));
  // Rating again from the chat sends only stars, so what was written before is kept.
  await query(
    `INSERT INTO reviews AS r (order_id, user_id, restaurant_id, food, delivery, tags, comment)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (order_id) DO UPDATE SET food = $4, delivery = COALESCE($5, r.delivery),
       tags = CASE WHEN $8 THEN $6 ELSE r.tags END, comment = CASE WHEN $9 THEN $7 ELSE r.comment END`,
    [
      order.order_id, user.id, order.restaurant.id, input.food, input.delivery ?? null, tags,
      (input.comment ?? "").trim().slice(0, 280), input.tags !== undefined, input.comment !== undefined,
    ],
  );
  return trackOrder(user, order.order_id);
}

/** What Twiggy's own diners said. The restaurant's `rating` in search still comes from the dataset. */
export async function restaurantReviews(restaurantId: string) {
  const { id } = await getRestaurant(restaurantId);
  const [[summary], reviews] = await Promise.all([
    query("SELECT count(*)::int AS count, round(avg(food), 1)::float8 AS average FROM reviews WHERE restaurant_id = $1", [id]),
    query(
      `SELECT split_part(u.name, ' ', 1) AS name, r.food, r.tags, r.comment, r.created_at,
              (SELECT string_agg(DISTINCT i.name, ', ') FROM order_items i WHERE i.order_id = r.order_id) AS dishes
       FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.restaurant_id = $1 ORDER BY r.created_at DESC LIMIT 12`,
      [id],
    ),
  ]);
  return {
    count: summary.count as number,
    average: summary.average as number | null,
    reviews: reviews as { name: string; food: number; tags: string[]; comment: string; created_at: string; dishes: string }[],
  };
}
export type RestaurantReviews = Awaited<ReturnType<typeof restaurantReviews>>;

// --- Favourites -------------------------------------------------------------

export async function listFavourites(user: User): Promise<string[]> {
  const rows = await query("SELECT restaurant_id FROM favourites WHERE user_id = $1 ORDER BY created_at DESC", [user.id]);
  return rows.map((row) => row.restaurant_id);
}

export async function setFavourite(user: User, restaurantId: string, liked: boolean): Promise<string[]> {
  const { id } = await getRestaurant(restaurantId);
  await query(
    liked
      ? "INSERT INTO favourites (user_id, restaurant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING"
      : "DELETE FROM favourites WHERE user_id = $1 AND restaurant_id = $2",
    [user.id, id],
  );
  return listFavourites(user);
}
