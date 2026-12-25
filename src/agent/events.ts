/** What Genie streams to the browser, one JSON object per server-sent event. */
import type { CartView } from "@/commerce/cart";
import type { Preview, TrackedOrder } from "@/commerce/orders";

export type GenieEvent =
  | { type: "tool"; id: string; name: string; label: string }
  | { type: "tool_done"; id: string; ok: boolean; summary: string; ms: number; shielded?: boolean }
  | { type: "text"; delta: string }
  | { type: "options"; options: string[] }
  | { type: "cart"; cart: CartView }
  | { type: "preview"; preview: Preview; stage: 1 | 2 }
  | { type: "order"; order: TrackedOrder }
  | { type: "done"; brain: string; ms: number; toolCalls: number; tokens: Tokens }
  | { type: "error"; message: string };

export interface Tokens { input: number; output: number }
export type Emit = (event: GenieEvent) => void;
