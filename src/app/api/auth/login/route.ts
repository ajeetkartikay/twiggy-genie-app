import { z } from "zod";
import { rateLimit, verifyPassword } from "@/auth";
import { TwiggyError } from "@/commerce/errors";
import { findLogin, getUser } from "@/commerce/users";
import { errorResponse, readBody } from "../../respond";
import { signIn } from "../shapes";

const Body = z.object({ email: z.email().max(200), password: z.string().max(200) });

export async function POST(request: Request) {
  try {
    const { email, password } = await readBody<z.infer<typeof Body>>(request, Body);
    await rateLimit(request, "login", 20, 600);
    await rateLimit(request, "login-email", 10, 600, email.toLowerCase());
    const login = await findLogin(email.toLowerCase());
    if (!(await verifyPassword(password, login?.password_hash)) || !login) {
      throw new TwiggyError("wrong_login", "That email and password don't match.", {}, 401);
    }
    return await signIn(await getUser(login.id));
  } catch (error) {
    return errorResponse(error);
  }
}
