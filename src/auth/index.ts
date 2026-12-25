/** Passwords, tokens and "who is calling?" for both the web app and the MCP server. */
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { query } from "@/db";
import { TwiggyError } from "@/commerce/errors";
import { getUser, type User } from "@/commerce/users";

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 32);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  // An unknown email still costs one scrypt run, so timing does not reveal who has an account.
  const [salt, hash] = (stored ?? `${"0".repeat(32)}:${"0".repeat(64)}`).split(":");
  const actual = await scrypt(password, Buffer.from(salt, "hex"), 32);
  return timingSafeEqual(actual, Buffer.from(hash, "hex")) && Boolean(stored);
}

export type TokenKind = "session" | "mcp" | "eval";
const LIFETIME_DAYS: Record<TokenKind, number> = { session: 30, mcp: 60, eval: 7 };
export const SESSION_COOKIE = "twiggy_session";
export const SESSION_SECONDS = LIFETIME_DAYS.session * 86_400;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Returns the token once. Only its hash is stored. */
export async function issueToken(userId: string, kind: TokenKind): Promise<string> {
  const token = `twg_${kind}_${randomBytes(32).toString("base64url")}`;
  await query("INSERT INTO tokens (token_hash, user_id, kind, expires_at) VALUES ($1, $2, $3, $4)", [
    hashToken(token), userId, kind, new Date(Date.now() + LIFETIME_DAYS[kind] * 86_400_000),
  ]);
  return token;
}

export async function revokeToken(token: string) {
  await query("DELETE FROM tokens WHERE token_hash = $1", [hashToken(token)]);
}

export async function userFromToken(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const [row] = await query("SELECT user_id FROM tokens WHERE token_hash = $1 AND expires_at > now()", [hashToken(token)]);
  return row ? getUser(row.user_id) : null;
}

function readCookie(request: Request, name: string): string | undefined {
  const match = request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match?.[1];
}

export function bearerToken(request: Request): string | undefined {
  return request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
}
export const sessionToken = (request: Request) => readCookie(request, SESSION_COOKIE);

/** The signed-in user, from a bearer token (MCP clients, scripts) or the session cookie (browser). */
export async function currentUser(request: Request): Promise<User | null> {
  return userFromToken(bearerToken(request) ?? sessionToken(request));
}

/** Fixed-window limiter in Postgres, so it holds across serverless instances. */
export async function rateLimit(request: Request, action: string, limit: number, windowSeconds: number, who?: string) {
  const caller = who ?? request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const [row] = await query<{ hits: number }>(
    `INSERT INTO rate_limits AS r (bucket, window_start, hits) VALUES ($1, now(), 1)
     ON CONFLICT (bucket) DO UPDATE SET
       hits = CASE WHEN r.window_start < now() - make_interval(secs => $2) THEN 1 ELSE r.hits + 1 END,
       window_start = CASE WHEN r.window_start < now() - make_interval(secs => $2) THEN now() ELSE r.window_start END
     RETURNING hits`,
    [`${action}:${caller}`, windowSeconds],
  );
  if (row.hits > limit) throw new TwiggyError("too_many_requests", "Too many requests. Please wait a minute.", {}, 429);
}
