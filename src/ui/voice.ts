/** The rules of a spoken chat, apart from the browser parts, so that they can be tested. */
import { rupees } from "./api";
import type { Preview } from "@/commerce/orders";

const HINGLISH = /\b(hai|kar|doon|aapka|lagbhag|nahi|chahiye|theek|yeh|shukriya|abhi)\b/i;
const bare = (text: string) => text.toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\b(genie|please|now|ok|okay|the|me|hey)\b/g, " ").replace(/\s+/g, " ").trim();

export type Command = "end" | "repeat" | "map" | "scene" | "again";

/** Words that steer the app itself. Everything else goes to Genie as it is, "yes" and "stop" to a preview included. */
export function readCommand(text: string, asked: boolean): Command | null {
  const words = bare(text);
  if (/^(bye|bye bye|goodbye|good bye|(stop|end|close) (listening|(voice )?(chat|mode)|voice|talking)|that s all|thats all|bas|band karo|mic (off|band))$/.test(words)) return "end";
  if (words === "stop" && !asked) return "end";
  if (/^(repeat( that)?|say (that|it) again|what did you say|phir se bolo|kya bola|dobara bolo)$/.test(words)) return "repeat";
  if (/^(show|open|see)( my)?( live)? map$|^map( dikhao)?$|^where is (my )?(rider|food) on map$/.test(words)) return "map";
  if (/^(show|open|see)( my)? (food|kitchen|dish)$|^(hide|close) map$/.test(words)) return "scene";
  if (/^(order|get)?( it| this| that)? ?(the same|same|again)( again| thing)?$|^reorder$|^phir se (order karo|mangwao|wahi)$/.test(words)) return "again";
  return null;
}

/** "Five" after "how many stars?" means five stars. */
export const asStars = (text: string) => (/^(one|two|three|four|five|[1-5])$/.test(text.toLowerCase().replace(/[^a-z1-5]/g, "")) ? `${text.replace(/[.!]/g, "")} stars` : text);

/** What a screen shows, said out loud. Nobody should have to look before saying yes. */
export function spoken(reply: string, preview?: Preview, options?: string[], placed = false): string {
  if (placed) return reply;
  if (preview) {
    const lead = reply.split(/(?<=[.!?])\s+/).filter((line) => !/\bsay yes\b|Shall I (place|order) it|Order kar doon/i.test(line)).join(" "); // asked once, at the end
    const items = preview.items.map((i) => `${i.quantity} ${i.name}`).join(", ");
    const bill = `${items}, from ${preview.restaurant.name}. ${rupees(preview.total)} in total, in about ${preview.eta_minutes} minutes.`;
    const already = lead.includes(rupees(preview.total)) && lead.includes(preview.restaurant.name); // Genie said it all in the reply
    const ask = HINGLISH.test(reply) ? "Order karne ke liye haan boliye." : "Say yes to order it, or tell me what to change.";
    return [lead, already ? "" : bill, ...preview.warnings.filter((warning) => !lead.includes(warning)), ask].filter(Boolean).join(" ");
  }
  if (options?.length) return `${reply} You can say ${options.slice(0, 4).join(", or ")}.`;
  return reply;
}

/** Browsers cut long speech off, so it is spoken one sentence at a time. */
export function sentences(text: string): string[] {
  const clean = text.replace(/₹\s?(\d+(?:,\d+)*)/g, "$1 rupees").replace(/×/g, "").replace(/[*_#“”"]/g, "").replace(/\s+/g, " ").trim();
  return clean.split(/(?<=[.!?])\s+/).filter((s) => /[\p{L}\p{N}]/u.test(s));
}

/** The most natural voice this browser has: online and "natural" voices first, and an Indian accent if there is one. */
export function pickVoice<V extends { name: string; lang: string }>(voices: V[], text: string): V | null {
  const wanted = HINGLISH.test(text) ? "hi-IN" : "en-IN";
  const score = (voice: V) => {
    const lang = voice.lang.replace("_", "-");
    const accent = lang === wanted ? 100 : lang === "en-IN" ? 80 : lang.startsWith("en") ? 20 : 0;
    return accent && accent + (/natural|neural/i.test(voice.name) ? 9 : 0) + (/google|online|premium|enhanced|siri/i.test(voice.name) ? 6 : 0);
  };
  const best = [...voices].sort((a, b) => score(b) - score(a))[0];
  return best && score(best) > 0 ? best : null;
}
