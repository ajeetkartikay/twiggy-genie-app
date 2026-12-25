import { orderHistory } from "@/commerce/orders";
import { json, requireUser } from "../../respond";

export const GET = (request: Request) => json(async () => ({ orders: await orderHistory(await requireUser(request)) }));
