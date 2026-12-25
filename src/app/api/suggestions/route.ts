import { suggest } from "@/agent/suggestions";
import { json, requireUser } from "../respond";

export const GET = (request: Request) => json(async () => suggest(await requireUser(request)));
