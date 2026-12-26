import { z } from "zod";
import { reviewOrder } from "@/commerce/reviews";
import { json, readBody, requireUser } from "../../../respond";

const stars = z.number().int().min(1).max(5);
const Review = z.object({ food: stars, delivery: stars.optional(), tags: z.array(z.string().max(40)).max(11).optional(), comment: z.string().max(280).optional() });

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  json(async () => reviewOrder(await requireUser(request), { ...(await readBody<z.infer<typeof Review>>(request, Review)), order_id: (await params).id }));
