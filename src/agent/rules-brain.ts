/**
 * The built-in brain: no model, no key, no quota.
 *
 * It takes over when every model is busy or missing, so the live link keeps working.
 * It uses the same tools and the same gate. It understands less, but breaks no rules.
 */
import { baseName } from "@/commerce/catalog";
import type { Toolbox } from "./tools";
import type { Wish } from "./understand";

type Say = (text: string) => void;
interface Found { dish: any; restaurant: any }

export async function runRules(wish: Wish, toolbox: Toolbox, say: Say): Promise<void> {
  const { state } = toolbox.context;
  /** Picks the English or the Hinglish wording. */
  const t = (english: string, hinglish: string) => say(wish.hinglish ? hinglish : english);

  if (wish.yes && state.offer) {
    const { name, ...offer } = state.offer;
    state.offer = undefined;
    const added = await toolbox.call("add_to_cart", offer);
    return added.ok ? showPreview() : say(added.data.error.message);
  }
  state.offer = undefined;
  if (wish.yes && toolbox.context.cart.items.length > 0) return showPreview();

  switch (wish.action) {
    case "track": {
      const { ok, data } = await toolbox.call("track_order");
      if (!ok) return t("You have no orders yet.", "Abhi tak koi order nahi hai.");
      const status = data.status.replaceAll("_", " ").toLowerCase();
      return data.minutes_left
        ? t(`Your order from ${data.restaurant.name} is ${status}, about ${data.minutes_left} minutes away.`, `${data.restaurant.name} ka order ${status} hai, lagbhag ${data.minutes_left} minute aur.`)
        : t(`Your last order from ${data.restaurant.name} is ${status}.`, `${data.restaurant.name} ka last order ${status} hai.`);
    }
    case "cancel": {
      const latest = await toolbox.call("track_order");
      if (!latest.ok) return t("There is no order to cancel.", "Cancel karne ke liye koi order nahi hai.");
      if (!latest.data.can_cancel) return tooLate(latest.data.status);
      const cancelled = await toolbox.call("cancel_order", { order_id: latest.data.order_id });
      return cancelled.ok ? t("Done, that order is cancelled.", "Ho gaya, order cancel kar diya.") : say(cancelled.data.error.message);
    }
    case "keep_order": return t("Okay, I haven't cancelled anything.", "Theek hai, maine kuch cancel nahi kiya.");
    case "may_cancel": {
      const { ok, data } = await toolbox.call("track_order");
      if (!ok) return t("There is no order to cancel.", "Cancel karne ke liye koi order nahi hai.");
      if (data.can_cancel) return t("Yes, you still can, because the kitchen hasn't started. Say \"cancel my order\" and I'll do it.", "Haan, abhi ho sakta hai, kitchen ne shuru nahi kiya. Karna ho to \"cancel my order\" boliye.");
      return tooLate(data.status);
    }
    case "rate": {
      if (!wish.quantity || wish.quantity > 5) return t("How many stars, from one to five?", "Kitne star, ek se paanch?");
      const { ok, data } = await toolbox.call("rate_order", { food: wish.quantity });
      return ok ? t(`Thank you. ${wish.quantity} out of 5 for ${data.restaurant.name}.`, `Shukriya! ${data.restaurant.name} ko 5 mein se ${wish.quantity}.`) : say(data.error.message);
    }
    case "clear": {
      for (const item of [...toolbox.context.cart.items]) await toolbox.call("update_cart_item", { dish_id: item.dish_id, quantity: 0 });
      return t("Your cart is empty. What shall we start with?", "Cart khaali kar diya. Kya mangwayein?");
    }
    case "view_cart": {
      const { cart } = toolbox.context;
      return cart.items.length ? showPreview() : t("Your cart is empty.", "Aapka cart khaali hai.");
    }
    case "quantity":
    case "remove": {
      const item = findCartItem()!;
      const quantity = wish.action === "remove" ? 0 : wish.quantity!;
      const changed = await toolbox.call("update_cart_item", { dish_id: item.dish_id, quantity });
      if (!changed.ok) return say(changed.data.error.message);
      if (changed.data.item_count === 0) return t("Removed. Your cart is empty now.", "Hata diya. Cart ab khaali hai.");
      return showPreview();
    }
    case "swap": return swap();
    case "usual": return usual();
  }

  if (wish.notVeg && !hasSomethingToSearch()) {
    return t("Okay, I'll go by the diet in your profile. What would you like to eat?", "Theek hai, main aapki profile ki diet dekhunga. Kya khayenge?");
  }
  if (!hasSomethingToSearch() && !wish.yourChoice) {
    return t(
      "I can find food, fill your cart and track your order. Try \"something spicy under ₹300\".",
      "Main khana dhoondh sakta hoon, cart bana sakta hoon aur order track kar sakta hoon. Boliye, kya khayenge?",
    );
  }
  return find();

  // --- helpers -------------------------------------------------------------

  function tooLate(status: string) {
    if (status === "CANCELLED") return t("That order is already cancelled.", "Woh order pehle hi cancel ho chuka hai.");
    if (status === "DELIVERED") return t("It's too late to cancel, because your last order has been delivered.", "Ab cancel nahi ho sakta, aapka last order deliver ho chuka hai.");
    return t("It's too late to cancel, because the kitchen has already started.", "Ab cancel nahi ho sakta, kitchen ne khana banana shuru kar diya hai.");
  }

  function hasSomethingToSearch() {
    return Boolean(
      wish.dishWords.length || wish.unknownFood.length || wish.restaurant || wish.cuisine || wish.meal || wish.light || wish.maxTotal ||
      wish.maxEta || wish.minSpice || wish.maxSpice || wish.vegOnly || wish.jainOnly || wish.avoid.length,
    );
  }

  function findCartItem() {
    const { items } = toolbox.context.cart;
    return items.find((item) => wish.dishWords.some((word) => item.name.toLowerCase().includes(word))) ?? items[0];
  }

  async function showPreview() {
    const { ok, data } = await toolbox.call("preview_order");
    if (!ok) return say(data.error.message);
    const names = data.items.map((i: any) => `${i.quantity} × ${i.name}`).join(", ");
    const warning = data.warnings.length ? ` ${data.warnings.join(" ")}` : "";
    t(
      `${names} from ${data.restaurant.name}, ₹${data.total}, about ${data.eta_minutes} minutes.${warning} Shall I place it?`,
      `${data.restaurant.name} se ${names}, ₹${data.total}, lagbhag ${data.eta_minutes} minute.${warning} Order kar doon?`,
    );
  }

  /** Searches with everything the message said, and returns the best dish that is a sensible answer. */
  async function search(query: string, quantity: number): Promise<{ best?: Found; data: any }> {
    const { data } = await toolbox.call("search_restaurants", {
      ...(query && { query }),
      ...(wish.cuisine && { cuisine: wish.cuisine }),
      ...(wish.minSpice && { min_spice: wish.minSpice }),
      ...(wish.maxSpice !== undefined && { max_spice: wish.maxSpice }),
      ...(wish.maxTotal && { max_price: Math.floor(wish.maxTotal / quantity) }),
      limit: 10,
    });
    // Someone asking for lunch or for "something spicy" does not want a plate of sweets.
    const wantsSweets = wish.cuisine === "Desserts" || query !== "";
    const restaurant = (data.restaurants ?? []).find((r: any) => wantsSweets || r.cuisine !== "Desserts");
    return { best: restaurant && { dish: restaurant.matching_dishes[0], restaurant }, data };
  }

  async function find() {
    const quantity = wish.quantity ?? state.quantity ?? 1;
    state.quantity = undefined;
    const query = [wish.restaurant, ...wish.dishWords, ...(wish.dishWords.length ? [] : wish.unknownFood)].filter(Boolean).join(" ");
    const { best, data } = await search(query, quantity);

    if (best && data.exact_match) {
      const added = await toolbox.call("add_to_cart", { dish_id: best.dish.id, quantity });
      if (added.ok) return showPreview();
      if (added.data.error.code === "different_restaurant") {
        state.offer = { dish_id: best.dish.id, name: best.dish.name, quantity, replace_cart: true };
        return t(
          `${best.dish.name} is from ${best.restaurant.name}, but your cart is from ${toolbox.context.cart.restaurant?.name}. Shall I start a new cart?`,
          `${best.dish.name} ${best.restaurant.name} se hai, par cart ${toolbox.context.cart.restaurant?.name} ka hai. Naya cart banaoon?`,
        );
      }
      if (toolbox.context.cart.items.length > 0 && best.dish.price * quantity <= (state.maxTotal ?? Infinity)) {
        // The dish alone fits the limit. Together with what is already in the cart it doesn't.
        state.offer = { dish_id: best.dish.id, name: best.dish.name, quantity, replace_cart: true };
        toolbox.replaceBlocked = true;
        return t(
          `${best.dish.name} is ₹${best.dish.price * quantity}, but together with your cart it goes over ₹${state.maxTotal}. Shall I start a new cart with just that?`,
          `${best.dish.name} ₹${best.dish.price * quantity} ka hai, par cart ke saath ₹${state.maxTotal} se zyada ho jaata hai. Sirf isse naya cart banaoon?`,
        );
      }
      return say(added.data.error.message);
    }

    const wanted = query || wish.cuisine || "that";
    const blocked = data.hidden_for_safety?.[0];
    const why = blocked
      ? wish.hinglish ? `${blocked.name} nahi de sakta: ${blocked.reason}.` : `I can't offer ${blocked.name}, because it ${blocked.reason}.`
      : wish.hinglish ? `Aapke paas ${wanted} nahi mila.` : `I couldn't find ${wanted} near you.`;

    // Look for the nearest safe thing: a partial match first, then anything within the stated limits.
    const similar = (data.suggestions ?? []).find((s: any) => query.toLowerCase().split(" ").some((word) => word && s.name.toLowerCase().includes(word)));
    const alternative = best ?? (similar && { dish: similar, restaurant: { name: similar.restaurant } }) ?? (wish.cuisine ? await withoutCuisine(quantity) : (await search("", quantity)).best);
    if (!alternative) return t(`${why} Nothing else fits those limits either. Give me a higher price or a longer time, and I'll look again.`, `${why} In limits mein kuch aur bhi nahi mila. Thoda zyada price ya time bataiye, main phir dekhta hoon.`);
    const { dish, restaurant } = alternative;
    state.offer = { dish_id: dish.id, name: dish.name, quantity };
    t(
      `${why} The closest safe option is ${dish.name} from ${restaurant.name} for ₹${dish.price}. Shall I add ${quantity > 1 ? quantity : "it"}?`,
      `${why} ${restaurant.name} ka ${dish.name} ₹${dish.price} mein safe hai. Add kar doon?`,
    );
  }

  async function withoutCuisine(quantity: number) {
    wish.cuisine = undefined;
    return (await search("", quantity)).best;
  }

  async function swap() {
    const { cart } = toolbox.context;
    const old = findCartItem()!;
    // "swap the paneer for a dosa": words that are not in the old dish describe the new one.
    const wanted = wish.dishWords.filter((word) => !old.name.toLowerCase().includes(word));
    const menu = await toolbox.call("get_menu", { restaurant_id: cart.restaurant!.id });
      const options = menu.data.dishes
      .filter((d: any) => d.safe_for_you && baseName(d) !== baseName(old))
      .filter((d: any) => !wish.lessSpicy || d.spice_level < old.spice_level)
      .filter((d: any) => !wish.minSpice || d.spice_level > old.spice_level)
      .filter((d: any) => wanted.every((word) => d.name.toLowerCase().includes(word)))
      .sort((a: any, b: any) => Math.abs(a.price - old.price) - Math.abs(b.price - old.price));

    for (const option of options.slice(0, 5)) {
      const added = await toolbox.call("add_to_cart", { dish_id: option.id, quantity: old.quantity });
      if (!added.ok) continue;
      await toolbox.call("update_cart_item", { dish_id: old.dish_id, quantity: 0 });
      return showPreview();
    }
    t(`${cart.restaurant!.name} has nothing else that fits. I kept your ${old.name}.`, `${cart.restaurant!.name} mein aur kuch fit nahi hua. ${old.name} rakha hai.`);
  }

  async function usual() {
    const { data } = await toolbox.call("get_usual_order", wish.restaurant ? { restaurant: wish.restaurant.replace(/'s$/, "") } : {});
    const favourite = data.usual.find((u: any) => u.available_now);
    if (!favourite) {
      return t(
        `I don't have a usual for you${wish.restaurant ? ` from ${wish.restaurant}` : ""} yet. What would you like today?`,
        "Abhi aapka koi usual yaad nahi hai. Aaj kya khayenge?",
      );
    }
    const added = await toolbox.call("add_to_cart", { dish_id: favourite.dish_id, quantity: wish.quantity ?? favourite.usual_quantity });
    return added.ok ? showPreview() : say(added.data.error.message);
  }
}
