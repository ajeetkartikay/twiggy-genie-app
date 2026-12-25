import { cancelOrder } from "@/commerce/orders";
import { json, requireUser } from "../../../respond";

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  json(async () => cancelOrder(await requireUser(request), (await params).id));
