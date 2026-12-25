/** POST /mcp: Streamable HTTP, one bearer token per user. */
import { createMcpHandler } from "@modelcontextprotocol/server";
import { bearerToken, userFromToken } from "@/auth";
import { createTwiggyServer } from "@/mcp/server";

const CORS = {
  "Access-Control-Allow-Origin": "*", // safe: this route ignores cookies and needs a bearer token
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "*, Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
};

async function handle(request: Request): Promise<Response> {
  const user = await userFromToken(bearerToken(request));
  if (!user) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Missing, invalid or expired bearer token. See the README for how to get one." } },
      { status: 401, headers: { ...CORS, "WWW-Authenticate": 'Bearer realm="twiggy"' } },
    );
  }
  // Stateless: a fresh server per request, already bound to this user.
  const response = await createMcpHandler(() => createTwiggyServer(user)).fetch(request);
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(CORS)) headers.set(name, value);
  return new Response(response.body, { status: response.status, headers });
}

export { handle as GET, handle as POST, handle as DELETE };
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
