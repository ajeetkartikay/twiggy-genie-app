import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { query } from "@/db";
import { createUser, type ProfileInput, type User } from "@/commerce/users";
import { createTwiggyServer } from "@/mcp/server";

export const newUser = (profile: ProfileInput = {}) =>
  createUser({ name: "Test", diet: "nonveg", allergens: [], city: "Bengaluru", ...profile });

/** The first dish matching a SQL condition. `r` is the restaurant and `d` the dish. */
export async function findDish(where: string): Promise<{ id: string; name: string; price: number; restaurant_id: string }> {
  const [dish] = await query(`SELECT d.* FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE ${where} ORDER BY d.id LIMIT 1`);
  if (!dish) throw new Error(`No dish where ${where}`);
  return dish as any;
}
export const OPEN = "r.is_open AND r.city = 'Bengaluru'";

/** A real MCP client wired to the real server, without HTTP in between. */
export async function mcpFor(user: User) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createTwiggyServer(user).connect(serverSide);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientSide);
  return async (name: string, args: Record<string, unknown> = {}): Promise<any> => {
    const result: any = await client.callTool({ name, arguments: args });
    return result.isError ? JSON.parse(result.content[0].text) : result.structuredContent;
  };
}
