/** User profiles: who is eating, where they are, and what they must never be served. */
import { randomUUID } from "node:crypto";
import { query, type Row } from "@/db";
import { TwiggyError } from "./errors";
import { DIETS, normaliseAllergens, type Diet } from "./guardrails";
import { CITIES, nearestArea, NEIGHBOURHOODS, parseCity } from "./places";

export interface User {
  id: string;
  email: string | null;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  budget: number | null;
}

export interface ProfileInput {
  name?: string;
  city?: string;
  neighbourhood?: string;
  address?: string;
  /** An exact pin. It decides the city and the neighbourhood. */
  lat?: number;
  lng?: number;
  diet?: string;
  allergens?: string[];
  budget?: number | null;
}

const COLUMNS = "id, email, name, city, address, lat, lng, diet, allergens, budget";

const DIET_ALIASES: Record<string, Diet> = {
  vegetarian: "veg", "non-veg": "nonveg", "non veg": "nonveg", non_veg: "nonveg", egg: "eggetarian",
};

function parseDiet(input: string): Diet {
  const wanted = input.trim().toLowerCase();
  const diet = DIET_ALIASES[wanted] ?? DIETS.find((name) => name === wanted);
  if (!diet) throw new TwiggyError("unknown_diet", `Diet must be one of: ${DIETS.join(", ")}.`);
  return diet;
}

function parseBudget(input: number | null | undefined): number | null {
  if (input == null) return null;
  if (!Number.isFinite(input) || input <= 0) throw new TwiggyError("bad_budget", "Budget must be a positive amount in rupees.");
  return Math.round(input);
}

/** Resolves a pin, or a city and neighbourhood, to an address with coordinates. */
function parseLocation(input: ProfileInput) {
  const street = input.address?.trim().slice(0, 160);
  if (input.lat !== undefined && input.lng !== undefined) {
    const pin = { lat: input.lat, lng: input.lng };
    const near = nearestArea(pin);
    if (!near) throw new TwiggyError("outside_delivery_area", `Twiggy doesn't deliver there yet. It delivers in ${CITIES.join(", ")}.`);
    return { city: near.city, address: [street, near.area, near.city].filter(Boolean).join(", "), ...pin };
  }
  const city = parseCity(input.city ?? "Bengaluru");
  const areas = NEIGHBOURHOODS[city];
  const area = input.neighbourhood && areas[input.neighbourhood] ? input.neighbourhood : Object.keys(areas)[0];
  return { city, address: [street, area, city].filter(Boolean).join(", "), ...areas[area] };
}

export async function createUser(
  input: ProfileInput & { name: string; email?: string; passwordHash?: string },
): Promise<User> {
  const place = parseLocation(input);
  const [user] = await query<User>(
    `INSERT INTO users (id, email, name, password_hash, city, address, lat, lng, diet, allergens, budget)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (email) DO NOTHING RETURNING ${COLUMNS}`,
    [
      randomUUID(), input.email ?? null, input.name, input.passwordHash ?? null,
      place.city, place.address, place.lat, place.lng,
      parseDiet(input.diet ?? "nonveg"), normaliseAllergens(input.allergens ?? []), parseBudget(input.budget),
    ],
  );
  if (!user) throw new TwiggyError("email_taken", "That email already has an account. Log in instead.", {}, 409);
  return user;
}

export async function getUser(userId: string): Promise<User> {
  const [user] = await query<User>(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [userId]);
  if (!user) throw new TwiggyError("no_user", "This account no longer exists.", {}, 401);
  return user;
}

export async function updateProfile(userId: string, input: ProfileInput): Promise<User> {
  const before = await getUser(userId);
  const moves = input.city !== undefined || input.neighbourhood !== undefined || input.address !== undefined || input.lat !== undefined;
  const place = moves ? parseLocation({ ...input, city: input.city ?? before.city }) : before;
  const [user] = await query<User>(
    `UPDATE users SET city = $2, address = $3, lat = $4, lng = $5, diet = $6, allergens = $7, budget = $8, name = $9
     WHERE id = $1 RETURNING ${COLUMNS}`,
    [
      userId, place.city, place.address, place.lat, place.lng,
      input.diet ? parseDiet(input.diet) : before.diet,
      input.allergens ? normaliseAllergens(input.allergens) : before.allergens,
      input.budget === undefined ? before.budget : parseBudget(input.budget),
      input.name ?? before.name,
    ],
  );
  return user;
}

export async function findLogin(email: string): Promise<Row | undefined> {
  return (await query("SELECT id, password_hash FROM users WHERE email = $1", [email]))[0];
}
