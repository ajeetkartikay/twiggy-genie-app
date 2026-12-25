/** The road from the kitchen to the door, for the live map. */
import { orderRoute } from "@/commerce/route";
import { json, requireUser } from "../../../respond";

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  json(async () => orderRoute(await requireUser(request), (await params).id));
