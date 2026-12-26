import { restaurantReviews } from "@/commerce/reviews";
import { json, requireUser } from "../../../respond";

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  json(async () => {
    await requireUser(request);
    return restaurantReviews((await params).id);
  });
