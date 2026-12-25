import { z } from "zod";
import { hashPassword, rateLimit } from "@/auth";
import { createUser } from "@/commerce/users";
import { errorResponse, readBody } from "../../respond";
import { ProfileShape, signIn, type ProfileBody } from "../shapes";

const Body = ProfileShape.extend({
  name: z.string().trim().min(1).max(60),
  email: z.email().max(200),
  password: z.string().min(8, "use at least 8 characters").max(200),
});

export async function POST(request: Request) {
  try {
    await rateLimit(request, "signup", 20, 600);
    const { password, email, ...profile } = await readBody<ProfileBody & { name: string; email: string; password: string }>(request, Body);
    return await signIn(await createUser({ ...profile, email: email.toLowerCase(), passwordHash: await hashPassword(password) }));
  } catch (error) {
    return errorResponse(error);
  }
}
