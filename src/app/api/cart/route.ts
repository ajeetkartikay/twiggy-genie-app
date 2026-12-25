import { z } from "zod";
import { addToCart, clearCart, setQuantity, viewCart } from "@/commerce/cart";
import { addInput, updateInput } from "@/mcp/schemas";
import { json, readBody, requireUser } from "../respond";

const Update = updateInput.extend({ added_by: z.string().max(24).optional() });

export const GET = (request: Request) => json(async () => viewCart(await requireUser(request)));
export const POST = (request: Request) =>
  json(async () => addToCart(await requireUser(request), await readBody<z.infer<typeof addInput>>(request, addInput)));
export const PATCH = (request: Request) =>
  json(async () => {
    const user = await requireUser(request);
    const { dish_id, quantity, added_by } = await readBody<z.infer<typeof Update>>(request, Update);
    return setQuantity(user, dish_id, quantity, added_by);
  });
export const DELETE = (request: Request) => json(async () => clearCart(await requireUser(request)));
