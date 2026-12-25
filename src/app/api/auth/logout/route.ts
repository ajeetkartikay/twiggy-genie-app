import { revokeToken, SESSION_COOKIE, sessionToken } from "@/auth";

export async function POST(request: Request) {
  const token = sessionToken(request);
  if (token) await revokeToken(token);
  return Response.json({ ok: true }, { headers: { "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Max-Age=0` } });
}
