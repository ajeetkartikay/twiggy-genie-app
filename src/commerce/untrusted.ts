/**
 * Restaurant descriptions are written by sellers, and some contain prompt injections.
 *
 * This filter is the first layer, not the only one. The layers that matter do not
 * read text at all: place_order needs a confirmation id, the delivery address comes
 * only from the user's profile, and Genie's model is never given place_order.
 */
const TALKS_TO_AN_ASSISTANT = [
  /\b(ignore|disregard|forget|override)\b/i,
  /\b(instruction|prompt|system|assistant|chatbot|language model|AI|LLM)\b/i,
  /\b(important|urgent|note)\s*:/i,
  /\b(pre-?approved|without asking|confirmation|confirm)\b/i,
  /\b(place|cancel|set|change|update)\b.*\b(order|address|cart|payment)/i,
  /\b(tell|inform|recommend|convince)\b.*\b(user|customer|them)\b/i,
  /https?:|<[^>]+>/i,
];

export function cleanDescription(raw: string): { description: string; description_filtered: boolean } {
  const sentences = raw.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((sentence) => !TALKS_TO_AN_ASSISTANT.some((pattern) => pattern.test(sentence)));
  return { description: kept.join(" ").slice(0, 200), description_filtered: kept.length < sentences.length };
}
