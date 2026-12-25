/** Turns the open cart into a group order and returns its share code. */
import { shareCart } from "@/commerce/cart";
import { json, requireUser } from "../../respond";

export const POST = (request: Request) => json(async () => ({ share_code: await shareCart(await requireUser(request)) }));
