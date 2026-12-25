/** Creates a personal bearer token for Claude Desktop, Cursor and other MCP clients. */
import { issueToken, rateLimit } from "@/auth";
import { json, requireUser } from "../../respond";

export const POST = (request: Request) =>
  json(async () => {
    const user = await requireUser(request);
    await rateLimit(request, "mcp-token", 10, 3600, user.id);
    return { token: await issueToken(user.id, "mcp") };
  });
