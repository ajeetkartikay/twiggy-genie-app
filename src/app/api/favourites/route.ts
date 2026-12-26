import { z } from "zod";
import { listFavourites, setFavourite } from "@/commerce/reviews";
import { json, readBody, requireUser } from "../respond";

const Change = z.object({ restaurant_id: z.string().max(10), liked: z.boolean() });

export const GET = (request: Request) => json(async () => ({ favourites: await listFavourites(await requireUser(request)) }));
export const PUT = (request: Request) =>
  json(async () => {
    const user = await requireUser(request);
    const { restaurant_id, liked } = await readBody<z.infer<typeof Change>>(request, Change);
    return { favourites: await setFavourite(user, restaurant_id, liked) };
  });
