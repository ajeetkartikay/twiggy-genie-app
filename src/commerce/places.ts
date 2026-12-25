/** Cities, neighbourhoods and the travel-time half of the delivery ETA. */
import { TwiggyError } from "./errors";

export interface Point { lat: number; lng: number }

// The first neighbourhood is the default address for a new user in that city.
export const NEIGHBOURHOODS: Record<string, Record<string, Point>> = {
  Bengaluru: {
    "MG Road": { lat: 12.9756, lng: 77.6066 },
    Indiranagar: { lat: 12.9784, lng: 77.6408 },
    Koramangala: { lat: 12.9352, lng: 77.6245 },
    Malleshwaram: { lat: 13.0035, lng: 77.5709 },
  },
  Mumbai: {
    "Bandra Kurla Complex": { lat: 19.0662, lng: 72.8697 },
    "Bandra West": { lat: 19.0596, lng: 72.8295 },
    Andheri: { lat: 19.1197, lng: 72.8464 },
    Dadar: { lat: 19.0178, lng: 72.8478 },
  },
  Delhi: {
    "Connaught Place": { lat: 28.6315, lng: 77.2167 },
    "Karol Bagh": { lat: 28.6519, lng: 77.1909 },
    "Lajpat Nagar": { lat: 28.5677, lng: 77.2433 },
    "Hauz Khas": { lat: 28.5494, lng: 77.2001 },
  },
  Hyderabad: {
    Abids: { lat: 17.3924, lng: 78.4752 },
    "Banjara Hills": { lat: 17.4156, lng: 78.4347 },
    Secunderabad: { lat: 17.4399, lng: 78.4983 },
    Gachibowli: { lat: 17.4401, lng: 78.3489 },
  },
  Chennai: {
    Egmore: { lat: 13.0732, lng: 80.2609 },
    "T Nagar": { lat: 13.0418, lng: 80.2341 },
    "Anna Nagar": { lat: 13.085, lng: 80.2101 },
    Mylapore: { lat: 13.0368, lng: 80.2676 },
  },
  Pune: {
    Shivajinagar: { lat: 18.5308, lng: 73.8475 },
    "Koregaon Park": { lat: 18.5362, lng: 73.8939 },
    Kothrud: { lat: 18.5074, lng: 73.8077 },
    "Viman Nagar": { lat: 18.5679, lng: 73.9143 },
  },
};
export const CITIES = Object.keys(NEIGHBOURHOODS);

const CITY_ALIASES: Record<string, string> = {
  bangalore: "Bengaluru", blr: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", madras: "Chennai", poona: "Pune",
};

export function parseCity(input: string): string {
  const wanted = input.trim().toLowerCase();
  const city = CITY_ALIASES[wanted] ?? CITIES.find((name) => name.toLowerCase() === wanted);
  if (!city) throw new TwiggyError("unknown_city", `Twiggy delivers in ${CITIES.join(", ")}.`);
  return city;
}

/** Straight-line distance in km (haversine formula). */
export function distanceKm(a: Point, b: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const DELIVERY_RADIUS_KM = 30;

/** The neighbourhood closest to a pin on the map, or null when Twiggy does not deliver there. */
export function nearestArea(point: Point): { city: string; area: string } | null {
  let best = { city: "", area: "", km: Infinity };
  for (const [city, areas] of Object.entries(NEIGHBOURHOODS)) {
    for (const [area, center] of Object.entries(areas)) {
      const km = distanceKm(point, center);
      if (km < best.km) best = { city, area, km };
    }
  }
  return best.km <= DELIVERY_RADIUS_KM ? { city: best.city, area: best.area } : null;
}

const ROAD_FACTOR = 1.3; // roads are longer than a straight line
const RIDER_KM_PER_HOUR = 25;

export function travelMinutes(from: Point, to: Point): number {
  return Math.ceil(((distanceKm(from, to) * ROAD_FACTOR) / RIDER_KM_PER_HOUR) * 60);
}
