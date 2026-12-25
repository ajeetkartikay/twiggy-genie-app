/** The delivery address, the road to it, and past orders. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { addToCart } from "@/commerce/cart";
import { orderHistory, placeOrder, previewOrder } from "@/commerce/orders";
import { nearestArea, NEIGHBOURHOODS } from "@/commerce/places";
import { orderRoute } from "@/commerce/route";
import type { User } from "@/commerce/users";
import { updateProfile } from "@/commerce/users";
import { along, measure, rideShare } from "@/ui/map/travel";
import { findDish, newUser, OPEN } from "./helpers";

async function order(user: User) {
  const dish = await findDish(`${OPEN}`);
  await addToCart(user, { dish_id: dish.id });
  const preview = await previewOrder(user);
  return placeOrder(user, preview.confirmation_id);
}
afterEach(() => vi.unstubAllGlobals());

describe("a delivery pin", () => {
  it("decides the city and the area", async () => {
    const pin = { lat: 19.061, lng: 72.831 };
    expect(nearestArea(pin)).toEqual({ city: "Mumbai", area: "Bandra West" });
    const user = await updateProfile((await newUser()).id, { ...pin, address: "Flat 12, Hill Road" });
    expect(user).toMatchObject({ ...pin, city: "Mumbai", address: "Flat 12, Hill Road, Bandra West, Mumbai" });
  });
  it("is refused outside the six cities", async () => {
    const user = await newUser();
    await expect(updateProfile(user.id, { lat: 26.85, lng: 80.95 })).rejects.toMatchObject({ code: "outside_delivery_area" });
  });
});

describe("the route on the map", () => {
  it("follows the roads, and asks the routing service only once", async () => {
    const roads = vi.fn(async () => Response.json({ routes: [{ geometry: { coordinates: [[77.61, 12.97], [77.62, 12.96]] } }] }));
    vi.stubGlobal("fetch", roads);
    const user = await newUser();
    const { order_id } = await order(user);
    const route = await orderRoute(user, order_id);
    expect(route.on_roads).toBe(true);
    expect(route.line[0]).toEqual([route.from.lng, route.from.lat]);
    expect(route.line.at(-1)).toEqual([user.lng, user.lat]);
    await orderRoute(user, order_id);
    expect(roads).toHaveBeenCalledTimes(1);
  });
  it("still has a line when the routing service is down", async () => {
    vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
    const user = await newUser();
    const route = await orderRoute(user, (await order(user)).order_id);
    expect(route.on_roads).toBe(false);
    expect(route.line.length).toBeGreaterThan(10);
  });
  it("is private to the person who ordered", async () => {
    const { order_id } = await order(await newUser());
    await expect(orderRoute(await newUser(), order_id)).rejects.toMatchObject({ code: "order_not_found" });
  });
  it("moves the rider from the kitchen to the door", () => {
    const a = NEIGHBOURHOODS.Mumbai.Dadar, b = NEIGHBOURHOODS.Mumbai.Andheri;
    const path = measure([[a.lng, a.lat], [72.85, 19.06], [b.lng, b.lat]]);
    expect(along(path, 0).point).toEqual([a.lng, a.lat]);
    expect(along(path, 1).point[1]).toBeCloseTo(b.lat, 6);
    expect(along(path, 0.5).left).toBeCloseTo(path.total / 2, 3);
    const timeline: any = [{ status: "OUT_FOR_DELIVERY", at: new Date(1000).toISOString() }, { status: "DELIVERED", at: new Date(3000).toISOString() }];
    expect([500, 2000, 9000].map((now) => rideShare(timeline, now))).toEqual([0, 0.5, 1]);
  });
});

it("past orders show what to order again, only to their owner", async () => {
  const user = await newUser();
  const { order_id } = await order(user);
  const [latest] = await orderHistory(user);
  expect(latest).toMatchObject({ order_id, items: [{ quantity: 1, dish_id: expect.any(String) }] });
  expect(await orderHistory(await newUser())).toEqual([]);
});
