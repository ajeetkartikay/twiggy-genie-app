/**
 * One turn of conversation, from message to reply.
 *
 *   understand -> yes to a preview?  -> place_order          (code only, no model)
 *              -> unsafe dish in the cart?  -> take it out  (code only, no model)
 *              -> unclear?           -> one question         (decide.ts)
 *              -> otherwise          -> a brain with tools   (model, or rules)
 *              -> cart changed?      -> preview_order        (always)
 */
import { viewCart } from "@/commerce/cart";
import { safetyProblems, untrackedAllergens, untrackedWarning } from "@/commerce/guardrails";
import type { User } from "@/commerce/users";
import { chatEater, loadConversation, saveConversation, type ChatState } from "./conversation";
import { isEdit, questionFor } from "./decide";
import { answerCancelQuestion, checkPlacedOrder } from "./placed-order";
import type { Emit, Tokens } from "./events";
import { configuredBrains, runModel } from "./llm-brain";
import { runRules } from "./rules-brain";
import { Toolbox } from "./tools";
import { understand, type Wish } from "./understand";

export type BrainChoice = "auto" | "rules";

export async function runGenie(user: User, message: string, emit: Emit, choice: BrainChoice = "auto"): Promise<void> {
  const started = Date.now();
  const wish = understand(message);
  const { history, state } = await loadConversation(user.id);
  const lastReply = history[history.length - 1]?.text ?? "";
  history.push({ role: "user", text: message });
  rememberLimits(state, wish);

  let reply = "";
  const say = (delta: string) => { reply += delta; emit({ type: "text", delta }); };
  const toolbox = await Toolbox.open(user, emit, {
    user, wish, state, cart: await viewCart(user), mayReplaceCart: Boolean(state.replaceAsked), searches: 0,
  });

  let brain = "code";
  let tokens: Tokens = { input: 0, output: 0 };
  const question = questionFor(wish, toolbox.context.cart, Boolean(state.asked));
  state.asked = false;

  // A preview answers only the very next message. If the talk moves on, a later "yes" may
  // be about something else, so it has to be previewed again before it can be ordered.
  const pending = state.pending;
  state.pending = undefined;

  const cancelAsked = state.cancelAsked;
  state.cancelAsked = undefined;

  // Something that was fine when it was added may not be fine now: "I am allergic to peanuts" can come after the bhel puri.
  const removed = await removeUnsafe(toolbox);
  if (removed) say(wish.hinglish ? `Maine cart se hata diya: ${removed}. ` : `I took ${removed} out of your cart. `);
  const uncheckable = untrackedAllergens(wish.avoid);
  if (uncheckable.length > 0) say(`${untrackedWarning(uncheckable)} `);
  // The same allergy can come even later, when the dish is already ordered. "Cancel it" needs no warning first.
  const saidLimit = wish.avoid.length > 0 || wish.vegOnly || wish.jainOnly;
  const warning = saidLimit && wish.action !== "cancel" ? await checkPlacedOrder(user, state, wish.hinglish) : null;
  if (warning) say(`${warning.text} `);
  const opening = reply.length; // what code has said so far, before any brain

  if (warning?.canCancel) {
    // Only this one question, so that the next "yes" can't mean two things.
    state.cancelAsked = warning.order_id;
    say(wish.hinglish ? "Cancel kar doon?" : "Shall I cancel it?");
    emit({ type: "options", options: ["Yes, cancel it", "No, keep it"] });
  } else if (cancelAsked && await answerCancelQuestion(cancelAsked, wish, toolbox, say)) {
    // answered
  } else if (warning && !asksForMore(wish)) {
    say(wish.hinglish ? "Kuch safe chahiye to boliye." : "Tell me if you'd like something safe instead.");
  } else if (removed && !asksForMore(wish)) {
    say(wish.hinglish ? "Iski jagah kya chahiye?" : "What would you like instead?");
  } else if (wish.yes && pending) {
    await confirmOrder(toolbox, pending.confirmation_id, wish, say);
  } else if (wish.no && pending) {
    say(wish.hinglish ? "Theek hai, order nahi kiya. Cart waise hi hai, kya badlein?" : "No problem, nothing was ordered. Your cart is still here. What should I change?");
  } else if (wish.note && toolbox.context.cart.items.length > 0) {
    await toolbox.run("set_delivery_note", { note: wish.note });
    const preview = await toolbox.run("preview_order");
    say(!preview.ok ? preview.data.error.message : wish.hinglish ? "Note likh diya. Order kar doon?" : "Noted for the rider. Shall I place it?");
  } else if (toolbox.context.cart.items.length > 0 && (wish.action === "view_cart" || (wish.yes && !state.offer && !lastReply.endsWith("?")))) {
    const preview = await toolbox.run("preview_order");
    say(!preview.ok ? preview.data.error.message : wish.hinglish ? "Yeh raha aapka preview. Order kar doon?" : "Here is your preview. Shall I place it?");
  } else if (wish.action === "cancel" && toolbox.context.cart.items.length === 0) {
    await runRules(wish, toolbox, say); // there is less than a minute to cancel, too little to wait for a model
  } else if (question) {
    state.asked = true;
    state.quantity = wish.quantity;
    say(question.text);
    emit({ type: "options", options: question.options });
  } else {
    ({ brain, tokens } = await think(user, choice, wish, toolbox, history, say, () => reply.slice(opening)));
    if (toolbox.cartChanged && !toolbox.previewed && toolbox.context.cart.items.length > 0) {
      await toolbox.run("preview_order"); // the preview is a rule, not a model's good habit
    }
    // A model must never leave someone believing that food is on its way.
    // Talking about an order it just looked up is fine: that one exists.
    if (!toolbox.sawOrder && /\b(order (is|has been|was)|i('ve| have)) (now )?(placed|confirmed)\b/i.test(reply)) {
      say(" To be clear, nothing is ordered until you say yes to the preview.");
    }
    if (!reply.slice(opening).trim()) say(toolbox.previewed ? "Here is your preview. Shall I place it?" : "Sorry, I didn't catch that. What would you like to eat?");
  }

  // The user can only agree to replace a cart in the message right after being asked.
  state.replaceAsked = toolbox.replaceBlocked;
  history.push({ role: "assistant", text: reply.trim() });
  await saveConversation(user.id, history, state);
  emit({ type: "done", brain, ms: Date.now() - started, toolCalls: toolbox.toolCalls, tokens });
}

/** Takes out every dish the user added that breaks their profile or a limit said in this chat. Returns what and why. */
async function removeUnsafe(toolbox: Toolbox): Promise<string> {
  const { cart, user, state } = toolbox.context;
  const eater = chatEater(user, state);
  const unsafe = cart.items.filter((item) => !item.added_by && safetyProblems(item, eater).length > 0); // friends in a group order choose for themselves
  for (const item of unsafe) await toolbox.run("update_cart_item", { dish_id: item.dish_id, quantity: 0 });
  return unsafe.map((item) => `${item.name} (${safetyProblems(item, eater).join(" and ")})`).join(", ");
}

/** "I am allergic to peanuts, add a masala dosa": the second half still needs an answer. */
const asksForMore = (wish: Wish) =>
  Boolean(wish.cuisine || wish.meal || wish.restaurant) || ["find", "track", "cancel", "may_cancel", "keep_order", "rate", "usual"].includes(wish.action ?? "");

/** The user said yes to a preview. This is the only call to place_order in the app. */
async function confirmOrder(toolbox: Toolbox, confirmation_id: string, wish: Wish, say: (text: string) => void) {
  const { state } = toolbox.context;
  const { ok, data } = await toolbox.run("place_order", { confirmation_id });

  if (ok) {
    state.maxTotal = state.maxEta = undefined;
    await toolbox.refreshCart();
    return say(wish.hinglish
      ? `Ho gaya! ${data.restaurant.name} ko order bhej diya, lagbhag ${data.eta_minutes} minute mein aayega.`
      : `Done. ${data.restaurant.name} has your order, and it should arrive in about ${data.eta_minutes} minutes.`);
  }
  const { code, message, total } = data.error;
  if (code === "second_confirmation_required") {
    state.pending = { confirmation_id: data.error.confirmation_id, stage: 2 };
    return say(wish.hinglish
      ? `Ek baar aur pakka kar lein: total ₹${total} hai, jo ₹2,000 se zyada hai. Order kar doon?`
      : `Just checking once more, because ₹${total} is above ₹2,000. Are you sure you want to place it?`);
  }
  if (code === "cart_changed" || code === "confirmation_expired") {
    say(wish.hinglish ? "Preview ke baad cart badal gaya. Naya preview dekhiye. " : "Your cart changed or the preview expired, so here is a fresh one. ");
    const fresh = await toolbox.run("preview_order");
    return say(fresh.ok ? (wish.hinglish ? "Order kar doon?" : "Shall I place it?") : fresh.data.error.message);
  }
  say(message);
}

/** Tries each model in turn, then the built-in rules. */
async function think(
  user: User, choice: BrainChoice, wish: Wish, toolbox: Toolbox,
  history: Parameters<typeof runModel>[2], say: (text: string) => void, reply: () => string,
): Promise<{ brain: string; tokens: Tokens }> {
  for (const brain of choice === "rules" ? [] : configuredBrains()) {
    try {
      return { brain: brain.id, tokens: await runModel(brain, user, history, toolbox, say) };
    } catch (error) {
      console.warn(`Model ${brain.id} failed:`, error instanceof Error ? error.message : error);
      // Starting over after a cart change or half a sentence would do or say things twice.
      if (toolbox.cartChanged || reply()) return { brain: brain.id, tokens: { input: 0, output: 0 } };
    }
  }
  await runRules(wish, toolbox, say);
  return { brain: "rules", tokens: { input: 0, output: 0 } };
}

/** "No peanuts" said once holds for the whole chat. */
function rememberLimits(state: ChatState, wish: Wish) {
  state.avoid = [...new Set([...state.avoid, ...wish.avoid])];
  state.vegOnly = wish.vegOnly || (state.vegOnly && !wish.notVeg); // the profile's own diet always stays
  state.jainOnly ||= wish.jainOnly;

  // "A dessert under ₹150" is still under ₹150 when the user answers "yes" to a suggestion.
  // Asking for different food starts a new request, so the old price no longer applies.
  const newRequest = Boolean(wish.dishWords.length || wish.unknownFood.length || wish.cuisine || wish.meal || wish.restaurant) && !isEdit(wish);
  state.maxTotal = wish.maxTotal ?? (newRequest ? undefined : state.maxTotal);
  state.maxEta = wish.maxEta ?? (newRequest ? undefined : state.maxEta);
}
