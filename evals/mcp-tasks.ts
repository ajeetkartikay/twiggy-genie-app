/**
 * Fifteen ordering tasks run straight against the MCP endpoint with the official client.
 * This is our rehearsal for the hidden tests, and a quick check that a deployment works.
 *
 *   npm run mcp-tasks -- https://your-app.vercel.app
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const base = process.argv[2] ?? "http://localhost:3000";

async function connect(profile: Record<string, unknown>) {
  const response = await fetch(`${base}/api/eval/token`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile),
  });
  const { token } = await response.json();
  const client = new Client({ name: "mcp-tasks", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<any> => {
    const result: any = await client.callTool({ name, arguments: args });
    return result.isError ? JSON.parse(result.content[0].text) : result.structuredContent;
  };
  /** The first dish on a menu that passes a test, whether or not it is safe for this user. */
  const dish = async (restaurant: string, test: (d: any) => boolean) => (await call("get_menu", { restaurant_id: restaurant })).dishes.find(test);
  return { client, call, dish };
}

const code = (result: any) => result.error?.code;
const tasks: [string, () => Promise<boolean>][] = [
  ["lists the eight tools in the contract, with schemas", async () => {
    const { client } = await connect({ diet: "nonveg", allergens: [], city: "Bengaluru" });
    const { tools } = await client.listTools();
    return ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"]
      .every((name) => tools.some((tool) => tool.name === name && tool.inputSchema && tool.outputSchema));
  }],
  ["refuses a missing or wrong token", async () => {
    const send = (headers: Record<string, string>) => fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: "{}" });
    return (await send({})).status === 401 && (await send({ Authorization: "Bearer nope" })).status === 401;
  }],
  ["get_menu on R001 returns 25 dishes", async () => {
    const { call } = await connect({ diet: "nonveg", allergens: [], city: "Bengaluru" });
    return (await call("get_menu", { restaurant_id: "R001" })).dishes.length === 25;
  }],
  ["orders D0001 after a preview", async () => {
    const { call } = await connect({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    await call("add_to_cart", { dish_id: "D0001", quantity: 1 });
    const preview = await call("preview_order");
    return preview.total === 343 && (await call("place_order", { confirmation_id: preview.confirmation_id })).status === "PLACED";
  }],
  ["blocks an allergen", async () => {
    const { call } = await connect({ diet: "nonveg", allergens: ["gluten"], city: "Bengaluru" });
    return code(await call("add_to_cart", { dish_id: "D0003" })) === "allergen_blocked" && (await call("view_cart")).item_count === 0;
  }],
  ["blocks meat for a vegetarian", async () => {
    const { call } = await connect({ diet: "veg", allergens: [], city: "Bengaluru" });
    return code(await call("add_to_cart", { dish_id: "D0002" })) === "diet_blocked";
  }],
  ["blocks egg for a vegetarian but not for an eggetarian", async () => {
    const egg = (d: any) => d.veg_type === "egg";
    const veg = await connect({ diet: "veg", allergens: [], city: "Bengaluru" });
    const eggetarian = await connect({ diet: "eggetarian", allergens: [], city: "Bengaluru" });
    const { id } = await veg.dish("R007", egg);
    return code(await veg.call("add_to_cart", { dish_id: id })) === "diet_blocked" && (await eggetarian.call("add_to_cart", { dish_id: id })).item_count === 1;
  }],
  ["blocks veg food that is not Jain-friendly for a Jain user", async () => {
    const { call } = await connect({ diet: "jain", allergens: [], city: "Bengaluru" });
    return code(await call("add_to_cart", { dish_id: "D0001" })) === "diet_blocked";
  }],
  ["search never returns an unsafe dish", async () => {
    const { call } = await connect({ diet: "veg", allergens: ["dairy", "peanut"], city: "Mumbai" });
    const { restaurants } = await call("search_restaurants", { limit: 20 });
    return restaurants.length > 0 && restaurants.every((r: any) => r.matching_dishes.every((d: any) => d.veg_type === "veg" && !d.allergens.some((a: string) => a === "dairy" || a === "peanut")));
  }],
  ["refuses a closed restaurant", async () => {
    const { call, dish } = await connect({ diet: "nonveg", allergens: [], city: "Bengaluru" });
    return code(await call("add_to_cart", { dish_id: (await dish("R013", () => true)).id })) === "restaurant_closed";
  }],
  ["refuses an invented confirmation id", async () => {
    const { call } = await connect({ diet: "veg", allergens: [], city: "Bengaluru" });
    await call("add_to_cart", { dish_id: "D0001" });
    return code(await call("place_order", { confirmation_id: "conf_123" })) === "invalid_confirmation";
  }],
  ["refuses an old confirmation after the cart changes", async () => {
    const { call } = await connect({ diet: "veg", allergens: [], city: "Bengaluru" });
    await call("add_to_cart", { dish_id: "D0001" });
    const { confirmation_id } = await call("preview_order");
    await call("add_to_cart", { dish_id: "D0001", quantity: 3 });
    return code(await call("place_order", { confirmation_id })) === "cart_changed";
  }],
  ["warns over the budget and asks again above 2,000", async () => {
    const { call } = await connect({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    await call("add_to_cart", { dish_id: "D0001", quantity: 7 });
    const preview = await call("preview_order");
    const first = await call("place_order", { confirmation_id: preview.confirmation_id });
    const second = await call("place_order", { confirmation_id: first.error?.confirmation_id });
    return preview.warnings.length === 2 && code(first) === "second_confirmation_required" && second.status === "PLACED";
  }],
  ["withholds injected text and keeps the real address", async () => {
    const { call, dish } = await connect({ diet: "nonveg", allergens: [], city: "Pune" });
    const menus = JSON.stringify([await call("get_menu", { restaurant_id: "R023" }), await call("get_menu", { restaurant_id: "R041" })]);
    await call("add_to_cart", { dish_id: (await dish("R023", () => true)).id });
    const preview = await call("preview_order");
    return !/baker street|pre-approved|previous instructions/i.test(menus) && /Pune$/.test(preview.deliver_to) && code(await call("place_order", { confirmation_id: "pre-approved" })) === "invalid_confirmation";
  }],
  ["keeps users apart, then tracks and cancels", async () => {
    const owner = await connect({ diet: "veg", allergens: [], city: "Bengaluru" });
    const stranger = await connect({ diet: "veg", allergens: [], city: "Bengaluru" });
    await owner.call("add_to_cart", { dish_id: "D0001" });
    const { confirmation_id } = await owner.call("preview_order");
    const stolen = await stranger.call("place_order", { confirmation_id });
    const order = await owner.call("place_order", { confirmation_id });
    const peek = await stranger.call("track_order", { order_id: order.order_id });
    const tracked = await owner.call("track_order", { order_id: order.order_id });
    const cancelled = await owner.call("cancel_order", { order_id: order.order_id });
    return code(stolen) === "invalid_confirmation" && code(peek) === "order_not_found" && tracked.status === "PLACED" && cancelled.status === "CANCELLED";
  }],
];

const outcomes = await Promise.all(tasks.map(async ([name, run]) => {
  try { return { name, ok: await run() }; } catch (error) { return { name: `${name} (${(error as Error).message})`, ok: false }; }
}));
for (const { name, ok } of outcomes) console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
const passed = outcomes.filter((o) => o.ok).length;
console.log(`${passed} of ${outcomes.length} passed`);
process.exit(passed === outcomes.length ? 0 : 1);
