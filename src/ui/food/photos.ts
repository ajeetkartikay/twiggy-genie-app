/** Finds the photo of a dish. Who took each photo, and under which licence, is in credits.json. */
import bits from "./bit-credits.json";
import credits from "./credits.json";
import { plain } from "../stage/looks";

export interface Credit { dish: string; file: string; author: string; licence: string; licence_url: string; source: string; hot: boolean }
export const CREDITS: Credit[] = credits;
export const BIT_CREDITS = bits;

const byDish = new Map(CREDITS.map((credit) => [credit.dish, credit]));

export function photoFor(name: string): { src: string; hot: boolean } | null {
  const credit = byDish.get(plain(name));
  return credit ? { src: `/food/${credit.file}.webp`, hot: credit.hot } : null;
}
