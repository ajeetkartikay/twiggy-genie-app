/** Shared wrapper for JSON routes: turns expected errors into clean responses. */
import { currentUser } from "@/auth";
import { TwiggyError } from "@/commerce/errors";
import type { User } from "@/commerce/users";

export async function json(work: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await work());
  } catch (error) {
    return errorResponse(error);
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof TwiggyError) {
    const { code, message, details } = error;
    return Response.json({ error: { code, message, ...details } }, { status: error.httpStatus });
  }
  console.error("Request failed:", error);
  return Response.json({ error: { code: "internal_error", message: "Something went wrong on our side." } }, { status: 500 });
}

export async function requireUser(request: Request): Promise<User> {
  const user = await currentUser(request);
  if (!user) throw new TwiggyError("not_signed_in", "Please sign in first.", {}, 401);
  return user;
}

export async function readBody<T>(request: Request, schema: { safeParse(value: unknown): any }): Promise<T> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new TwiggyError("bad_request", `${issue.path.join(".") || "body"}: ${issue.message}`);
  }
  return parsed.data;
}
