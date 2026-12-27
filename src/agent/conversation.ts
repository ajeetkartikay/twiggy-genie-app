/** Genie's memory of one chat. It is stored on the server, so a browser can't forge a pending order. */
import type { Eater } from "@/commerce/guardrails";
import type { User } from "@/commerce/users";
import { query } from "@/db";

export interface Turn { role: "user" | "assistant"; text: string }

export interface ChatState {
  /** The preview the user is looking at. Only a "yes" to this can place an order. */
  pending?: { confirmation_id: string; stage: 1 | 2 };
  /** A dish Genie suggested without adding it, so that "yes" knows what it refers to. */
  offer?: { dish_id: string; name: string; quantity: number; replace_cart?: boolean };
  /** True right after Genie asked whether to replace a cart from another restaurant. */
  replaceAsked?: boolean;
  /** The placed order Genie just warned about and offered to cancel. */
  cancelAsked?: string;
  /** True right after a clarifying question, so Genie never asks twice in a row. */
  asked?: boolean;
  /** "make it two" with an empty cart: keep the two for the next message. */
  quantity?: number;
  /** Price and time limits of the request being worked on. They outlive a "yes", and end with a new request. */
  maxTotal?: number;
  maxEta?: number;
  /** Limits stated in this chat, on top of the profile. An allergen stays for the whole chat. */
  avoid: string[];
  vegOnly?: boolean;
  jainOnly?: boolean;
}

/** Who the food must be safe for: the profile, plus the limits said in this chat. */
export const chatEater = (user: User, state: ChatState): Eater => ({
  diet: state.jainOnly ? "jain" : state.vegOnly && user.diet !== "jain" ? "veg" : user.diet,
  allergens: [...user.allergens, ...state.avoid],
});

/** Limits said in this chat that the profile doesn't have. A new chat forgets them, so the app offers to save them first. */
export const chatLimits = (user: User, state: ChatState) => ({
  allergens: state.avoid.filter((name) => !user.allergens.includes(name)),
  diet: chatEater(user, state).diet === user.diet ? null : chatEater(user, state).diet,
});
export type ChatLimits = ReturnType<typeof chatLimits>;

const KEEP_TURNS = 40;

export async function loadConversation(userId: string): Promise<{ history: Turn[]; state: ChatState }> {
  const [row] = await query("SELECT history, state FROM conversations WHERE user_id = $1", [userId]);
  return { history: row?.history ?? [], state: { avoid: [], ...row?.state } };
}

export async function saveConversation(userId: string, history: Turn[], state: ChatState) {
  await query(
    `INSERT INTO conversations (user_id, history, state) VALUES ($1, $2::jsonb, $3::jsonb)
     ON CONFLICT (user_id) DO UPDATE SET history = $2::jsonb, state = $3::jsonb`,
    [userId, JSON.stringify(history.slice(-KEEP_TURNS)), JSON.stringify(state)],
  );
}

export async function resetConversation(userId: string) {
  await query("DELETE FROM conversations WHERE user_id = $1", [userId]);
}
