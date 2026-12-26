/**
 * The gate between a brain and the tools. Every tool call passes through here first.
 *
 * The MCP server already enforces the profile. The gate adds what only the chat knows:
 * limits the user just said out loud, and which actions their words actually asked for.
 */
import type { CartView } from "@/commerce/cart";
import { getDish } from "@/commerce/catalog";
import { safetyProblems } from "@/commerce/guardrails";
import type { User } from "@/commerce/users";
import type { ChatState } from "./conversation";
import type { Wish } from "./understand";

export interface GateContext {
  user: User;
  wish: Wish;
  state: ChatState;
  cart: CartView;
  /** Set when Genie asked about replacing the cart, and the user has now replied. */
  mayReplaceCart: boolean;
  /** Searches made in this turn. A model that finds nothing tends to keep trying. */
  searches: number;
}

const MAX_SEARCHES = 3;

type Args = Record<string, any>;
export type Verdict = { allow: true; args: Args } | { allow: false; reason: string };
const no = (reason: string): Verdict => ({ allow: false, reason });

export async function gate(name: string, args: Args, ctx: GateContext): Promise<Verdict> {
  const { wish, state } = ctx;

  switch (name) {
    case "place_order":
      return no("Only the user can place an order, by answering yes to the preview.");

    case "cancel_order":
      return wish.action === "cancel" ? { allow: true, args } : no("The user did not ask to cancel. Ask them first.");

    case "rate_order":
      return wish.action === "rate" ? { allow: true, args } : no("The user did not give a rating. Ask them for one to five stars.");

    case "search_restaurants":
      if ((ctx.searches += 1) > MAX_SEARCHES) return no("That is enough searching. Tell the user what you found, or offer a suggestion.");
      return {
        allow: true,
        args: {
          ...args,
          exclude_allergens: [...new Set([...(args.exclude_allergens ?? []), ...state.avoid])],
          ...(state.vegOnly && { veg_only: true }),
          ...(state.jainOnly && { jain_only: true }),
          ...(state.maxTotal && { max_price: Math.min(args.max_price ?? Infinity, state.maxTotal) }),
          ...(state.maxEta && { max_eta_minutes: Math.min(args.max_eta_minutes ?? Infinity, state.maxEta) }),
        },
      };

    case "add_to_cart": {
      const dish = await getDish(String(args.dish_id));
      const diet = state.jainOnly ? "jain" : state.vegOnly && ctx.user.diet !== "jain" ? "veg" : ctx.user.diet;
      const problems = safetyProblems(dish, { diet, allergens: [...ctx.user.allergens, ...state.avoid] });
      if (problems.length > 0) return no(`${dish.name} ${problems.join(" and ")}, which the user ruled out. Pick another dish.`);

      if (args.replace_cart && !ctx.mayReplaceCart && ctx.cart.items.length > 0) {
        return no(`The cart has dishes from ${ctx.cart.restaurant?.name}. Ask the user before replacing it.`);
      }
      const already = args.replace_cart ? 0 : ctx.cart.total;
      const total = already + dish.price * (args.quantity ?? 1);
      if (state.maxTotal && total > state.maxTotal && wish.action !== "swap") {
        return no(`That makes the total ₹${total}, above the limit of ₹${state.maxTotal}. Something cheaper, or a higher limit, would work.`);
      }
      return { allow: true, args };
    }

    default:
      return { allow: true, args };
  }
}
