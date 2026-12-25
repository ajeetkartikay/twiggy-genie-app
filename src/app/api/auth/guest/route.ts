/** A demo account: a full user without an email, so that anyone can try Twiggy in one step. */
import { rateLimit } from "@/auth";
import { createUser } from "@/commerce/users";
import { errorResponse, readBody } from "../../respond";
import { ProfileShape, signIn, type ProfileBody } from "../shapes";

export async function POST(request: Request) {
  try {
    await rateLimit(request, "guest", 40, 600);
    const profile = await readBody<ProfileBody>(request, ProfileShape);
    return await signIn(await createUser({ ...profile, name: profile.name ?? "Guest" }));
  } catch (error) {
    return errorResponse(error);
  }
}
