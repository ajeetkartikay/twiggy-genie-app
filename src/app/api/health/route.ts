/** GET /api/health: is the database up, and does each model provider accept its key? Never shows a key. */
import { query } from "@/db";
import { json } from "../respond";

const PROVIDERS = [
  { name: "google", variable: "GOOGLE_GENERATIVE_AI_API_KEY", url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", header: (key: string) => ({ "x-goog-api-key": key }) },
  { name: "groq", variable: "GROQ_API_KEY", url: "https://api.groq.com/openai/v1/models", header: (key: string) => ({ authorization: `Bearer ${key}` }) },
  { name: "openrouter", variable: "OPENROUTER_API_KEY", url: "https://openrouter.ai/api/v1/key", header: (key: string) => ({ authorization: `Bearer ${key}` }) },
];

async function checkKey({ variable, url, header }: (typeof PROVIDERS)[number]): Promise<string> {
  const key = process.env[variable]?.trim();
  if (!key) return "no key";
  if (!/^[\x21-\x7e]+$/.test(key)) return "key was pasted wrong: it has spaces, line breaks or hidden dots in it";
  try {
    const { ok, status } = await fetch(url, { headers: header(key), signal: AbortSignal.timeout(5000), cache: "no-store" });
    return ok ? "ready" : `key refused (${status})`;
  } catch (error) {
    return `not reachable (${error instanceof Error ? error.name : "unknown"})`;
  }
}

export const dynamic = "force-dynamic";

export const GET = () =>
  json(async () => {
    const [{ count }] = await query("SELECT count(*)::int AS count FROM dishes");
    const models = await Promise.all(PROVIDERS.map(async (provider) => [provider.name, await checkKey(provider)]));
    return { database: "ready", dishes: count, models: Object.fromEntries(models), without_models: "built-in rules" };
  });
