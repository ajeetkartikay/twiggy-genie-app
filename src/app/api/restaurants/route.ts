/** GET /api/restaurants?query=biryani&max_price=300&veg_only=true. The same filters as the MCP tool. */
import { searchRestaurants, type SearchFilters } from "@/commerce/catalog";
import { TwiggyError } from "@/commerce/errors";
import { searchInput } from "@/mcp/schemas";
import { json, requireUser } from "../respond";

export const GET = (request: Request) =>
  json(async () => {
    const user = await requireUser(request);
    const filters: Record<string, unknown> = {};
    for (const [key, value] of new URL(request.url).searchParams) {
      if (key === "exclude_allergens") filters[key] = value.split(",");
      else if (value === "true" || value === "false") filters[key] = value === "true";
      else filters[key] = value !== "" && !Number.isNaN(Number(value)) && key !== "query" ? Number(value) : value;
    }
    const parsed = searchInput.safeParse(filters);
    if (!parsed.success) throw new TwiggyError("bad_request", `${parsed.error.issues[0].path.join(".")}: ${parsed.error.issues[0].message}`);
    return searchRestaurants(user, parsed.data as SearchFilters);
  });
