import { TwiggyError } from "@/commerce/errors";
import { trackOrder, placeOrder } from "@/commerce/orders";
import { placeInput } from "@/mcp/schemas";
import { json, readBody, requireUser } from "../respond";

/** The latest order, or null for someone who has not ordered yet. */
export const GET = (request: Request) =>
  json(async () => {
    const user = await requireUser(request);
    return trackOrder(user).catch((error) => {
      if (error instanceof TwiggyError && error.code === "order_not_found") return null;
      throw error;
    });
  });
export const POST = (request: Request) =>
  json(async () => {
    const user = await requireUser(request);
    return placeOrder(user, (await readBody<{ confirmation_id: string }>(request, placeInput)).confirmation_id);
  });
