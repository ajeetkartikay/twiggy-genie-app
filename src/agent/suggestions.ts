/** Opening suggestions, from the time of day, the weather and past orders. Real dishes, already safe for this user. */
import { baseName, searchRestaurants, type SearchFilters } from "@/commerce/catalog";
import { usualOrder } from "@/commerce/orders";
import type { User } from "@/commerce/users";

export type DayPart = "morning" | "afternoon" | "evening" | "night";
export type Sky = "rain" | "hot" | "cold" | "clear";
export interface Weather { temperature: number; sky: Sky }

export function dayPart(now = new Date()): DayPart {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(now));
  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 16) return "afternoon";
  if (hour >= 16 && hour < 21) return "evening";
  return "night";
}

const IDEAS: Record<DayPart, { label: string; filters: SearchFilters }[]> = {
  morning: [
    { label: "Breakfast", filters: { cuisine: "South Indian", max_spice: 2 } },
    { label: "Light start", filters: { cuisine: "Healthy" } },
  ],
  afternoon: [
    { label: "Lunch", filters: { cuisine: "North Indian" } },
    { label: "Quick lunch", filters: { max_eta_minutes: 30, cuisine: "South Indian" } },
  ],
  evening: [
    { label: "Evening snack", filters: { cuisine: "Street Food" } },
    { label: "Dinner", filters: { cuisine: "Biryani" } },
  ],
  night: [
    { label: "Late dinner", filters: { cuisine: "Chinese" } },
    { label: "Something sweet", filters: { cuisine: "Desserts" } },
  ],
};
const FOR_SKY: Partial<Record<Sky, { label: string; filters: SearchFilters }>> = {
  rain: { label: "For the rain", filters: { cuisine: "Street Food", min_spice: 2 } },
  cold: { label: "To warm up", filters: { min_spice: 3, cuisine: "North Indian" } },
  hot: { label: "For the heat", filters: { cuisine: "Healthy", max_spice: 1 } },
};

/** Current weather from Open-Meteo, a free service with no key. Only city coordinates are sent. */
async function getWeather(user: User): Promise<Weather | null> {
  try {
    const place = `latitude=${user.lat.toFixed(1)}&longitude=${user.lng.toFixed(1)}`;
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${place}&current=temperature_2m,weather_code`, {
      signal: AbortSignal.timeout(1500), next: { revalidate: 1800 },
    } as RequestInit);
    if (!response.ok) return null;
    const { current } = await response.json();
    const temperature = Math.round(current.temperature_2m);
    const raining = current.weather_code >= 51;
    return { temperature, sky: raining ? "rain" : temperature >= 32 ? "hot" : temperature <= 18 ? "cold" : "clear" };
  } catch {
    return null; // the weather is a nice extra, never a reason to fail
  }
}

export async function suggest(user: User) {
  const [weather, { usual }] = await Promise.all([getWeather(user), usualOrder(user)]);
  const part = dayPart();
  const ideas: { label: string; filters: SearchFilters }[] = [...(weather && FOR_SKY[weather.sky] ? [FOR_SKY[weather.sky]!] : []), ...IDEAS[part], { label: "Fastest nearby", filters: { sort_by: "eta" } }, { label: "Under ₹200", filters: { max_price: 200 } }, { label: "Top rated nearby", filters: {} }];

  const suggestions: { label: string; dish: string; price: number; message: string }[] = [];
  const favourite = usual.find((u) => u.available_now);
  if (favourite) {
    suggestions.push({ label: "Your usual", dish: favourite.name, price: favourite.price, message: `My usual from ${favourite.restaurant}` });
  }
  for (const idea of ideas) {
    const { restaurants } = await searchRestaurants(user, { ...idea.filters, limit: 1 });
    const dish = restaurants[0]?.matching_dishes[0];
    const name = dish && baseName(dish);
    if (!name || suggestions.some((s) => s.dish.startsWith(name))) continue;
    suggestions.push({ label: idea.label, dish: name, price: dish.price, message: `Order ${name} from ${restaurants[0].name}` });
  }
  return { day_part: part, weather, suggestions: suggestions.slice(0, 4) };
}
