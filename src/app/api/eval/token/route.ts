/** POST /api/eval/token: creates a fresh user with the given profile for automated tests. */
import { z } from "zod";
import { issueToken, rateLimit } from "@/auth";
import { createUser } from "@/commerce/users";
import { json, readBody } from "../../respond";

const Profile = z.object({
  diet: z.string().default("nonveg"),
  allergens: z.array(z.string()).default([]),
  city: z.string().default("Bengaluru"),
  budget: z.number().nullish(),
});

export const POST = (request: Request) =>
  json(async () => {
    await rateLimit(request, "eval-token", 300, 60);
    const profile = await readBody<z.infer<typeof Profile>>(request, Profile);
    const user = await createUser({ ...profile, name: "Eval user" });
    return { token: await issueToken(user.id, "eval"), user_id: user.id };
  });
