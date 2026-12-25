import { getMenu } from "@/commerce/catalog";
import { json, requireUser } from "../../../respond";

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  json(async () => getMenu(await requireUser(request), (await params).id));
