/** Finds the photo of a dish. Who took each photo, and under which licence, is in credits.json. */
import credits from "./credits.json";

export interface Credit { dish: string; file: string; author: string; licence: string; licence_url: string; source: string; hot: boolean }
export const CREDITS: Credit[] = credits;

const byDish = new Map(CREDITS.map((credit) => [credit.dish, credit]));

/** "Masala Dosa (Large)" is the same photo as "Masala Dosa". */
const plain = (name: string) => name.replace(/ \((Regular|Large|Special|Combo)\)$/, "");

export function photoFor(name: string): { large: string; small: string; hot: boolean } | null {
  const credit = byDish.get(plain(name));
  return credit ? { large: `/food/${credit.file}.webp`, small: `/food/${credit.file}-small.webp`, hot: credit.hot } : null;
}
