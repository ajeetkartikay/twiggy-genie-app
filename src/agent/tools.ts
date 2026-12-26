/**
 * Genie's connection to Twiggy. It is an ordinary MCP client talking to the same MCP
 * server that Claude Desktop uses, so Genie has no private shortcut into the database.
 */
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { viewCart, type CartView } from "@/commerce/cart";
import { untrackedAllergens, untrackedWarning } from "@/commerce/guardrails";
import type { User } from "@/commerce/users";
import { createTwiggyServer } from "@/mcp/server";
import type { Emit } from "./events";
import { gate, type GateContext } from "./gate";

export interface ToolResult { ok: boolean; data: any }

const LABELS: Record<string, string> = {
  search_restaurants: "Searching kitchens near you",
  get_menu: "Reading the menu",
  add_to_cart: "Adding to your cart",
  update_cart_item: "Changing the quantity",
  view_cart: "Checking your cart",
  preview_order: "Preparing your preview",
  place_order: "Placing your order",
  track_order: "Finding your order",
  cancel_order: "Cancelling the order",
  set_delivery_note: "Writing your note",
  rate_order: "Saving your rating",
  get_usual_order: "Remembering what you like",
};

export class Toolbox {
  toolCalls = 0;
  cartChanged = false;
  previewed = false;
  /** Set when this turn looked at an order that was really placed. */
  sawOrder = false;
  /** Set when the server refused to mix restaurants, so the next message may agree to replace the cart. */
  replaceBlocked = false;

  private constructor(readonly client: Client, private emit: Emit, readonly context: GateContext) {}

  static async open(user: User, emit: Emit, context: GateContext): Promise<Toolbox> {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createTwiggyServer(user).connect(serverSide);
    const client = new Client({ name: "genie", version: "1.0.0" });
    await client.connect(clientSide);
    return new Toolbox(client, emit, context);
  }

  /** For the brains. Goes through the gate. */
  async call(name: string, args: Record<string, any> = {}): Promise<ToolResult> {
    const verdict = await gate(name, args, this.context).catch((error) => ({ allow: false as const, reason: String(error.message) }));
    if (verdict.allow) return this.run(name, verdict.args);
    const id = this.start(name);
    this.emit({ type: "tool_done", id, ok: false, summary: verdict.reason, ms: 0 });
    return { ok: false, data: { error: { code: "blocked_by_genie", message: verdict.reason } } };
  }

  /** For genie.ts only, which is the one place that may place an order. */
  async run(name: string, args: Record<string, any> = {}): Promise<ToolResult> {
    const id = this.start(name);
    const started = Date.now();
    const result: any = await this.client.callTool({ name, arguments: args });
    const ok = !result.isError;
    const data = ok ? result.structuredContent : JSON.parse(result.content[0].text);
    const shielded = JSON.stringify(data).includes('"description_filtered":true');
    this.emit({ type: "tool_done", id, ok, summary: summarise(name, ok, data), ms: Date.now() - started, ...(shielded && { shielded }) });

    if (ok && (name === "add_to_cart" || name === "update_cart_item" || name === "set_delivery_note")) this.updateCart(data);
    if (ok && name === "preview_order") {
      this.previewed = true;
      data.warnings = [...data.warnings, ...this.chatWarnings(data.total)];
      this.context.state.pending = { confirmation_id: data.confirmation_id, stage: 1 };
      this.emit({ type: "preview", preview: data, stage: 1 });
    }
    if (ok && (name === "track_order" || name === "cancel_order" || name === "place_order" || name === "rate_order")) { this.sawOrder = true; this.emit({ type: "order", order: data }); }
    if (data.error?.code === "different_restaurant") this.replaceBlocked = true;
    return { ok, data };
  }

  /** What the MCP server can't know, because it was only said in this chat. */
  private chatWarnings(total: number): string[] {
    const { user, state } = this.context;
    const unknown = untrackedAllergens(state.avoid).filter((name) => !user.allergens.includes(name));
    return [
      ...(unknown.length > 0 ? [untrackedWarning(unknown)] : []),
      ...(state.maxTotal && total > state.maxTotal ? [`₹${total} is over the ₹${state.maxTotal} you asked for.`] : []),
    ];
  }

  async refreshCart() {
    this.updateCart(await viewCart(this.context.user));
  }

  private updateCart(cart: CartView) {
    this.context.cart = cart;
    this.cartChanged = true;
    this.previewed = false; // an older preview no longer matches this cart
    this.context.state.pending = undefined;
    this.emit({ type: "cart", cart });
  }

  private start(name: string): string {
    this.toolCalls += 1;
    const id = `t${this.toolCalls}`;
    this.emit({ type: "tool", id, name, label: LABELS[name] ?? name });
    return id;
  }
}

/** One plain line per tool call, for the trace the user can read. */
function summarise(name: string, ok: boolean, data: any): string {
  if (!ok) return data.error?.message ?? "That didn't work.";
  switch (name) {
    case "search_restaurants": {
      const hidden = data.hidden_for_safety.length;
      const closest = data.suggestions.map((dish: any) => dish.name).slice(0, 2).join(" and ");
      const found = data.total_restaurants === 0 ? `No exact match${closest && `. Closest: ${closest}`}` : `${data.total_restaurants} ${data.total_restaurants === 1 ? "kitchen" : "kitchens"} found`;
      return hidden ? `${found}. Left out ${data.hidden_for_safety[0].name}: ${data.hidden_for_safety[0].reason}` : found;
    }
    case "get_menu": return `${data.restaurant.name}: ${data.dishes.filter((d: any) => d.safe_for_you).length} of ${data.dishes.length} dishes are safe for you`;
    case "add_to_cart":
    case "update_cart_item":
    case "view_cart": return data.item_count === 0 ? "Cart is empty" : `${data.item_count} in cart, ₹${data.total}`;
    case "set_delivery_note": return data.note ? `“${data.note}”` : "Note removed";
    case "rate_order": return `${data.rating} out of 5 for ${data.restaurant.name}`;
    case "preview_order": return `₹${data.total}, about ${data.eta_minutes} minutes`;
    case "get_usual_order": return data.usual.length ? data.usual.map((u: any) => u.name).slice(0, 2).join(", ") : "No past orders yet";
    default: return data.status ? data.status.replaceAll("_", " ").toLowerCase() : "Done";
  }
}
