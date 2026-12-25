/** A guest is a full user without an email, so visitors can try Genie in one step. */
import { rateLimit } from "@/auth";
import { createUser } from "@/commerce/users";
import { errorResponse, readBody } from "../../respond";
import { ProfileShape, signIn, type ProfileBody } from "../shapes";

export async function POST(request: Request) {
  try {
    await rateLimit(request, "guest", 40, 600);
    return await signIn(await createUser({ ...(await readBody<ProfileBody>(request, ProfileShape)), name: "Guest" }));
  } catch (error) {
    return errorResponse(error);
  }
}
