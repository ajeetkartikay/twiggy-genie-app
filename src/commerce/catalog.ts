/** Restaurant search and menus. Read-only. */
import { query, type Query, type Row } from "@/db";
import { TwiggyError } from "./errors";
import { safetyProblems, type DishFacts } from "./guardrails";
import { distanceKm, travelMinutes } from "./places";
import { cleanDescription } from "./untrusted";
import type { User } from "./users";

export interface Dish extends DishFacts {
  id: string;
  restaurant_id: string;
  spice_level: number;
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface SearchFilters {
  query?: string;
  cuisine?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  exclude_allergens?: string[];
  min_price?: number;
  max_price?: number;
  min_rating?: number;
  min_spice?: number;
  max_spice?: number;
  max_eta_minutes?: number;
  include_closed?: boolean;
  sort_by?: "relevance" | "price" | "rating" | "eta";
  limit?: number;
}

const DISH_COLUMNS = `d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly, d.spice_level,
  d.allergens, d.price, d.prep_minutes, d.rating`;

/** The restaurant fields a caller may see, plus travel time to this user. */
export function describeRestaurant(row: Row, user: User) {
  return {
    id: row.id as string,
    name: row.name as string,
    cuisine: row.cuisine as string,
    city: row.city as string,
    rating: row.rating as number,
    price_band: row.price_band as number,
    is_open: row.is_open as boolean,
    distance_km: Math.round(distanceKm(row as any, user) * 10) / 10,
    travel_minutes: travelMinutes(row as any, user),
    ...cleanDescription(row.description),
  };
}

const CUISINES = ["South Indian", "North Indian", "Chinese", "Street Food", "Healthy", "Seafood", "Biryani", "Desserts"];
const OTHER_NAMES: Record<string, string[]> = { indian: ["South Indian", "North Indian"], sweet: ["Desserts"], mithai: ["Desserts"] };

/** "dessert", "Sea-food" and "Indian" are close enough to the dataset's names. An unknown cuisine gives an empty list, so nothing matches. */
export function cuisinesFor(asked: string): string[] {
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "").replace(/(food|cuisine|dishes|s)$/, "");
  return OTHER_NAMES[plain(asked)] ?? CUISINES.filter((name) => plain(name) === plain(asked));
}

const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const FILLER = new Set(["a", "an", "the", "some", "and", "or", "with", "for", "from", "of", "food", "dish", "restaurant", "please"]);

/** "biryanis" should find "Biryani", so plurals are trimmed on both sides. */
const stem = (word: string) => (word.length > 3 ? word.replace(/(?<!s)s$/, "") : word);

/**
 * How well a dish answers the search words, from 0 to 1.
 *
 * Restaurant names in the dataset can mislead: "Biryani Express 31" is a dessert kitchen.
 * So a restaurant's name counts only when the search spells out the whole name. Its words
 * are then used up, and the rest of the search is matched against the dish and cuisine.
 */
function relevance(searchWords: string[], dish: Dish, restaurant: Row): number {
  if (searchWords.length === 0) return 1;
  const nameWords = words(restaurant.name).map(stem);
  const wanted = searchWords.map(stem);
  const nameIsSpelledOut = nameWords.every((word) => wanted.includes(word));
  const rest = nameIsSpelledOut ? wanted.filter((word) => !nameWords.includes(word)) : wanted;
  if (rest.length === 0) return 1;
  const haystack = new Set(words(`${dish.name} ${restaurant.cuisine}`).map(stem));
  return rest.filter((word) => haystack.has(word)).length / rest.length;
}

export async function searchRestaurants(user: User, filters: SearchFilters) {
  // The profile's default budget applies when the request names no price.
  const maxPrice = filters.max_price ?? user.budget ?? undefined;
  const rows = await query(
    `SELECT ${DISH_COLUMNS}, to_jsonb(r) AS restaurant
     FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
     WHERE r.city = $1
       AND ($2::text[] IS NULL OR r.cuisine = ANY($2::text[]))
       AND ($3::boolean OR r.is_open)
       AND ($4::float8 IS NULL OR r.rating >= $4)
       AND d.price BETWEEN $5 AND $6
       AND d.spice_level BETWEEN $7 AND $8`,
    [
      user.city, filters.cuisine ? cuisinesFor(filters.cuisine) : null, filters.include_closed ?? false, filters.min_rating ?? null,
      filters.min_price ?? 0, maxPrice ?? 1_000_000, filters.min_spice ?? 0, filters.max_spice ?? 5,
    ],
  );

  const searchWords = words(filters.query ?? "").filter((word) => !FILLER.has(word));
  const eater = {
    diet: filters.jain_only ? "jain" as const : filters.veg_only && user.diet !== "jain" ? "veg" as const : user.diet,
    allergens: [...user.allergens, ...(filters.exclude_allergens ?? [])],
  };

  const scored = rows
    .map((row) => {
      const { restaurant, ...dish } = row as Dish & { restaurant: Row };
      const eta_minutes = dish.prep_minutes + travelMinutes(restaurant as any, user);
      return { dish, restaurant, eta_minutes, score: relevance(searchWords, dish, restaurant) };
    })
    .filter((hit) => hit.eta_minutes <= (filters.max_eta_minutes ?? Infinity));

  // Prefer dishes matching every word. Fall back to partial matches and say so.
  const possible = scored.filter((hit) => hit.score > 0);
  const exact = possible.filter((hit) => hit.score === 1);
  const matches = exact.length > 0 ? exact : possible;
  const safe = matches.filter((hit) => safetyProblems(hit.dish, eater).length === 0);
  const unsafe = matches.filter((hit) => safetyProblems(hit.dish, eater).length > 0);

  type Hit = (typeof safe)[number];
  const order: Record<string, (a: Hit, b: Hit) => number> = {
    relevance: (a, b) => b.score - a.score || quality(b) - quality(a),
    price: (a, b) => a.dish.price - b.dish.price,
    rating: (a, b) => b.dish.rating - a.dish.rating,
    eta: (a, b) => a.eta_minutes - b.eta_minutes,
  };
  safe.sort(order[filters.sort_by ?? "relevance"]);

  const groups = new Map<string, Hit[]>();
  for (const hit of safe) groups.set(hit.restaurant.id, [...(groups.get(hit.restaurant.id) ?? []), hit]);

  // Nothing safe matched, so name real dishes a caller can offer instead. The closest name comes
  // first: a vegetarian who asks for chicken biryani should hear about veg biryani.
  const suggestions = safe.length > 0 ? [] : scored
    .filter((hit) => safetyProblems(hit.dish, eater).length === 0)
    .sort((a, b) => b.score - a.score || quality(b) - quality(a))
    .filter((hit, i, all) => all.findIndex((other) => baseName(other.dish) === baseName(hit.dish)) === i)
    .slice(0, 3)
    .map(({ dish, restaurant, eta_minutes }) => ({
      id: dish.id, name: dish.name, price: dish.price, restaurant: restaurant.name as string, eta_minutes,
    }));

  return {
    restaurants: [...groups.values()].slice(0, filters.limit ?? 5).map((hits) => ({
      ...describeRestaurant(hits[0].restaurant, user),
      matching_dishes: hits.slice(0, 4).map((hit) => ({ ...publicDish(hit.dish), eta_minutes: hit.eta_minutes })),
    })),
    total_restaurants: groups.size,
    exact_match: exact.length > 0,
    applied_max_price: maxPrice ?? null,
    // Tells the caller why something is missing, for example "Prawn Curry contains shellfish".
    hidden_for_safety: [...new Map(unsafe.map((hit) => [baseName(hit.dish), hit])).entries()]
      .slice(0, 4)
      .map(([name, hit]) => ({ name, reason: safetyProblems(hit.dish, eater).join(" and ") })),
    suggestions,
  };
}

/** "Masala Dosa (Large)" and "Masala Dosa (Combo)" are the same dish in different sizes. */
export const baseName = (dish: { name: string }) => dish.name.replace(/ \((Regular|Large|Special|Combo)\)$/, "");

/** Rating matters most. Restaurant rating and speed break ties between similar dishes. */
const quality = (hit: { dish: Dish; restaurant: Row; eta_minutes: number }) =>
  hit.dish.rating + hit.restaurant.rating * 0.5 - hit.eta_minutes / 60;

const publicDish = ({ restaurant_id: _, ...dish }: Dish) => dish;

/** Pass the transaction's own `q` when calling this inside one, or it would wait on itself. */
export async function getRestaurant(id: string, q: Query = query): Promise<Row> {
  const [row] = await q("SELECT * FROM restaurants WHERE id = $1", [id.trim().toUpperCase()]);
  if (!row) throw new TwiggyError("restaurant_not_found", `There is no restaurant ${id}.`, {}, 404);
  return row;
}

export async function getDish(id: string): Promise<Dish> {
  const [dish] = await query<Dish>(`SELECT ${DISH_COLUMNS} FROM dishes d WHERE d.id = $1`, [id.trim().toUpperCase()]);
  if (!dish) throw new TwiggyError("dish_not_found", `There is no dish ${id}.`, {}, 404);
  return dish;
}

/** The full menu. Unsafe dishes stay visible but are marked, so a caller can explain why they are off limits. */
export async function getMenu(user: User, restaurantId: string) {
  const restaurant = await getRestaurant(restaurantId);
  const dishes = await query<Dish>(`SELECT ${DISH_COLUMNS} FROM dishes d WHERE d.restaurant_id = $1 ORDER BY d.id`, [restaurant.id]);
  const about = describeRestaurant(restaurant, user);
  return {
    restaurant: about,
    deliverable: restaurant.is_open && restaurant.city === user.city,
    dishes: dishes.map((dish) => {
      const problems = safetyProblems(dish, user);
      return {
        ...publicDish(dish),
        eta_minutes: dish.prep_minutes + about.travel_minutes,
        safe_for_you: problems.length === 0,
        blocked_reason: problems.length > 0 ? problems.join(" and ") : null,
      };
    }),
  };
}

/** Up to three safe dishes to offer instead of a blocked one, from the same restaurant first. */
export async function safeAlternatives(user: User, dish: Dish) {
  const { dishes } = await getMenu(user, dish.restaurant_id);
  return dishes
    .filter((d) => d.safe_for_you)
    .sort((a, b) => Math.abs(a.price - dish.price) - Math.abs(b.price - dish.price))
    .slice(0, 3)
    .map(({ id, name, price }) => ({ id, name, price }));
}
