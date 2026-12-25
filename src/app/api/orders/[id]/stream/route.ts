/** Live tracking, pushed to the chat with server-sent events. */
import { trackOrder } from "@/commerce/orders";
import { errorResponse, requireUser } from "../../../respond";
import { streamChanges } from "../../../sse";

export const maxDuration = 300;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    const { id } = await params;
    await trackOrder(user, id); // a wrong id answers 404 instead of an empty stream
    return streamChanges(request, () => trackOrder(user, id), 1500, (o) => o.status === "DELIVERED" || o.status === "CANCELLED");
  } catch (error) {
    return errorResponse(error);
  }
}
