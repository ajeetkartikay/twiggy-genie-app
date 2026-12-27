/**
 * "I am allergic to peanuts", said after the bhel puri was ordered.
 *
 * The cart is empty by then, so checking the cart is not enough. This checks the order itself.
 * It never cancels by itself: it warns, and asks while cancelling is still possible.
 */
import { getDish } from "@/commerce/catalog";
import { safetyProblems } from "@/commerce/guardrails";
import { trackOrder } from "@/commerce/orders";
import type { User } from "@/commerce/users";
import { chatEater, type ChatState } from "./conversation";
import type { Toolbox } from "./tools";
import type { Wish } from "./understand";

const RECENT_MS = 3 * 60 * 60_000; // a meal that came yesterday needs no warning

export interface OrderWarning { text: string; order_id: string; canCancel: boolean }

export async function checkPlacedOrder(user: User, state: ChatState, hinglish: boolean): Promise<OrderWarning | null> {
  const order = await trackOrder(user).catch(() => null); // no order yet
  if (!order || order.status === "CANCELLED" || Date.now() - Date.parse(order.placed_at) > RECENT_MS) return null;

  const eater = chatEater(user, state);
  const found: string[] = [];
  for (const item of order.items.filter((one) => !one.added_by)) { // friends in a group order chose for themselves
    const problems = safetyProblems(await getDish(item.dish_id), eater);
    if (problems.length > 0) found.push(`${item.name} (${problems.join(" and ")})`);
  }
  if (found.length === 0) return null;

  const what = found.join(", ");
  const dangerous = what.includes("contains ");
  const say = (english: string, hindi: string) => ({ text: hinglish ? hindi : english, order_id: order.order_id, canCancel: order.can_cancel });
  if (order.can_cancel) {
    return say(`Wait, the order you just placed has ${what}.`, `Rukiye, aapke order mein ${what} hai.`);
  }
  if (order.status === "DELIVERED") {
    return say(
      `Your last order had ${what}.${dangerous ? " Please don't eat it. If you already did and feel unwell, get medical help right away." : ""}`,
      `Aapke last order mein ${what} tha.${dangerous ? " Use mat khaiye. Agar kha liya hai aur tabiyat theek nahi lag rahi, to turant doctor se miliye." : ""}`,
    );
  }
  return say(
    `Careful, your order has ${what}. It's too late to cancel, because the kitchen has already started.${dangerous ? " Please don't eat it when it arrives." : ""}`,
    `Dhyan dein, aapke order mein ${what} hai. Ab cancel nahi ho sakta, kitchen ne shuru kar diya hai.${dangerous ? " Jab aaye to use mat khaiye." : ""}`,
  );
}

/** The answer to "Shall I cancel it?". Returns false when the message is about something else. */
export async function answerCancelQuestion(orderId: string, wish: Wish, toolbox: Toolbox, say: (text: string) => void): Promise<boolean> {
  if (wish.yes || wish.action === "cancel") {
    const { ok } = await toolbox.run("cancel_order", { order_id: orderId });
    if (ok) say(wish.hinglish ? "Order cancel kar diya. Iski jagah kya chahiye?" : "Done, that order is cancelled. What would you like instead?");
    else say(wish.hinglish ? "Ab cancel nahi ho sakta, kitchen ne shuru kar diya hai. Jab aaye to use mat khaiye." : "It's too late now, because the kitchen has just started. Please don't eat it when it arrives.");
    return true;
  }
  if (wish.no || wish.action === "keep_order" || /\bkeep\b/i.test(wish.text)) {
    say(wish.hinglish ? "Theek hai, order chalne deta hoon. Bas dhyan rakhiye." : "Okay, I'll leave the order as it is. Please be careful with it.");
    return true;
  }
  return false;
}
