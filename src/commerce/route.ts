/**
 * The way from the kitchen to the door.
 *
 * Twiggy has no real riders. The simulator decides when the food leaves and arrives, and
 * the rider on the map moves along this route between those two moments. The route itself
 * is real: OSRM finds it on OpenStreetMap roads. If OSRM can't be reached, the rider
 * follows a simple curve, and the answer says so.
 */
import { query } from "@/db";
import { TwiggyError } from "./errors";
import type { Point } from "./places";
import type { User } from "./users";

export interface Route { from: Point; to: Point; /** [lng, lat] pairs, as maps expect them. */ line: [number, number][]; on_roads: boolean }

const OSRM = "https://router.project-osrm.org/route/v1/driving";

async function roadsBetween(from: Point, to: Point): Promise<[number, number][] | null> {
  try {
    const url = `${OSRM}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const response = await fetch(url, { signal: AbortSignal.timeout(4000), headers: { "User-Agent": "TwiggyGenie/1.0" } });
    if (!response.ok) return null;
    const line = (await response.json())?.routes?.[0]?.geometry?.coordinates;
    return Array.isArray(line) && line.length > 1 ? line : null;
  } catch {
    return null;
  }
}

/** A gentle arc, so that the map still works without a routing service. */
export function curveBetween(from: Point, to: Point, points = 40): [number, number][] {
  const bend = { lat: (from.lat + to.lat) / 2 + (to.lng - from.lng) * 0.18, lng: (from.lng + to.lng) / 2 - (to.lat - from.lat) * 0.18 };
  return Array.from({ length: points + 1 }, (_, i) => {
    const t = i / points;
    const mix = (a: number, b: number, c: number) => (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t ** 2 * c;
    return [mix(from.lng, bend.lng, to.lng), mix(from.lat, bend.lat, to.lat)];
  });
}

export async function orderRoute(user: User, orderId: string): Promise<Route> {
  const [order] = await query(
    `SELECT o.route, o.drop_lat, o.drop_lng, r.lat, r.lng FROM orders o JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.id = $1 AND o.user_id = $2`,
    [orderId, user.id],
  );
  if (!order) throw new TwiggyError("order_not_found", `You have no order ${orderId}.`, {}, 404);
  const from = { lat: order.lat, lng: order.lng };
  const to = { lat: order.drop_lat ?? user.lat, lng: order.drop_lng ?? user.lng };
  if (order.route) return { from, to, line: order.route, on_roads: true };

  const roads = await roadsBetween(from, to);
  if (!roads) return { from, to, line: curveBetween(from, to), on_roads: false };
  // Roads start at the kerb. The line should start at the kitchen and end at the door.
  const line: [number, number][] = [[from.lng, from.lat], ...roads, [to.lng, to.lat]];
  await query("UPDATE orders SET route = $2::jsonb WHERE id = $1", [orderId, JSON.stringify(line)]);
  return { from, to, line, on_roads: true };
}
