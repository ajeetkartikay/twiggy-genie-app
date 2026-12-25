import { previewOrder } from "@/commerce/orders";
import { json, requireUser } from "../../respond";

export const POST = (request: Request) => json(async () => previewOrder(await requireUser(request)));
