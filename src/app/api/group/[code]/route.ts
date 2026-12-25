/** A group order, opened by friends from the shared link. No account needed. */
import { z } from "zod";
import { rateLimit } from "@/auth";
import { addToCart, findSharedCart, setQuantity, viewCart } from "@/commerce/cart";
import { getMenu } from "@/commerce/catalog";
import { TwiggyError } from "@/commerce/errors";
import { DIETS, normaliseAllergens, type Diet } from "@/commerce/guardrails";
import { getUser } from "@/commerce/users";
import { json, readBody } from "../../respond";

type Context = { params: Promise<{ code: string }> };

/** The friend's view: the shared cart and the menu. Nothing else about the host. */
async function groupView(code: string) {
  const host = await getUser((await findSharedCart(code)).user_id);
  const cart = await viewCart(host);
  return {
    host: host.name.split(" ")[0],
    city: host.city,
    cart: { items: cart.items, total: cart.total, restaurant: cart.restaurant },
    menu: cart.restaurant ? (await getMenu(host, cart.restaurant.id)).dishes.filter((dish) => dish.safe_for_you) : [],
  };
}

const Change = z.object({
  name: z.string().trim().min(1).max(24).regex(/^[\p{L}\p{M}\p{N} .'-]+$/u, "use letters and numbers only"),
  dish_id: z.string().max(10),
  quantity: z.number().int().min(0).max(10),
  diet: z.enum(DIETS).default("nonveg"),
  allergens: z.array(z.string().max(30)).max(10).default([]),
});

export const GET = (_: Request, { params }: Context) => json(async () => groupView((await params).code));

export const POST = (request: Request, { params }: Context) =>
  json(async () => {
    const { code } = await params;
    await rateLimit(request, "group", 60, 60);
    const change = await readBody<z.infer<typeof Change>>(request, Change);
    const host = await getUser((await findSharedCart(code)).user_id);
    const cart = await viewCart(host);
    const mine = cart.items.find((item) => item.dish_id === change.dish_id && item.added_by === change.name);

    if (mine) {
      await setQuantity(host, change.dish_id, change.quantity, change.name);
    } else if (change.quantity > 0) {
      if (cart.items.length >= 30) throw new TwiggyError("group_full", "This group cart is full.");
      await addToCart(host, {
        dish_id: change.dish_id, quantity: change.quantity,
        guest: { name: change.name, diet: change.diet as Diet, allergens: normaliseAllergens(change.allergens) },
      });
    }
    return groupView(code);
  });
