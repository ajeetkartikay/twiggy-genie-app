import { trackOrder } from "@/commerce/orders";
import { json, requireUser } from "../../respond";

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  json(async () => trackOrder(await requireUser(request), (await params).id));
