/**
 * Ask or act? This is the whole policy.
 *
 *  - Ask when an edit has nothing to edit, or could mean more than one dish.
 *  - Ask when the message gives nothing to search for ("something nice").
 *  - Otherwise act. A preview always follows, so a wrong guess costs one more message.
 *  - Never ask twice in a row. After one question, act on whatever we know.
 */
import type { CartView } from "@/commerce/cart";
import type { Wish } from "./understand";

export interface Question { text: string; options: string[] }

export function questionFor(wish: Wish, cart: CartView, alreadyAsked: boolean): Question | null {
  const hi = wish.hinglish;

  if (isEdit(wish) && cart.items.length === 0) {
    const count = wish.quantity ? `${wish.quantity} ` : "";
    return {
      text: hi ? `Aapka cart abhi khaali hai. ${count}kya chahiye?` : `Your cart is empty right now. What would you like${count ? ` ${count}of` : ""}?`,
      options: ["Masala dosa", "Something spicy under ₹300", "Surprise me"],
    };
  }
  if (isEdit(wish) && cart.items.length > 1 && !mentionsCartItem(wish, cart)) {
    return {
      text: hi ? "Kaunsi dish?" : "Which dish do you mean?",
      options: cart.items.slice(0, 4).map((item) => item.name),
    };
  }
  if (!alreadyAsked && isVague(wish)) {
    return {
      text: hi ? "Kis cheez ka mood hai? Teekha, halka ya meetha?" : "What are you in the mood for: something spicy, something light, or something sweet?",
      options: ["Something spicy", "A light meal", "A dessert", "Surprise me"],
    };
  }
  return null;
}

export const isEdit = (wish: Wish) => wish.action === "quantity" || wish.action === "swap" || wish.action === "remove";

const mentionsCartItem = (wish: Wish, cart: CartView) =>
  wish.dishWords.some((word) => cart.items.some((item) => item.name.toLowerCase().includes(word)));

/** Wants food, but names no dish, cuisine, taste, meal, limit or restaurant. */
export function isVague(wish: Wish): boolean {
  if (wish.yes || wish.no || wish.action || wish.yourChoice) return false;
  const clues = [
    wish.dishWords.length, wish.unknownFood.length, wish.restaurant, wish.cuisine, wish.meal, wish.light,
    wish.maxTotal, wish.maxEta, wish.minSpice, wish.maxSpice, wish.vegOnly, wish.jainOnly, wish.avoid.length,
  ];
  const wantsFood = /\b(something|anything|food|hungry|eat|order|khana|kuch|bhook|craving|meal)\b/i.test(wish.text);
  return wantsFood && !clues.some(Boolean);
}
