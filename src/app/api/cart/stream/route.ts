/** Live cart for a group order: the host sees friends' dishes appear. */
import { viewCart } from "@/commerce/cart";
import { errorResponse, requireUser } from "../../respond";
import { streamChanges } from "../../sse";

export const maxDuration = 300;

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    return streamChanges(request, () => viewCart(user), 2500);
  } catch (error) {
    return errorResponse(error);
  }
}
