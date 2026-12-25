import { z } from "zod";
import { issueToken, SESSION_COOKIE, SESSION_SECONDS } from "@/auth";
import type { User } from "@/commerce/users";

export const ProfileShape = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  city: z.string().max(40).optional(),
  neighbourhood: z.string().max(60).optional(),
  address: z.string().max(160).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  diet: z.string().max(20).optional(),
  allergens: z.array(z.string().max(30)).max(20).optional(),
  budget: z.number().positive().max(100_000).nullish(),
});
export type ProfileBody = z.infer<typeof ProfileShape>;

/** Signs the browser in. The cookie is HTTP-only, so page scripts can't read the token. */
export async function signIn(user: User): Promise<Response> {
  const token = await issueToken(user.id, "session");
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return Response.json({ user }, {
    headers: { "Set-Cookie": `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}${secure}` },
  });
}
