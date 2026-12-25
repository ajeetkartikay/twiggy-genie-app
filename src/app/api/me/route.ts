import { currentUser } from "@/auth";
import { updateProfile } from "@/commerce/users";
import { json, readBody, requireUser } from "../respond";
import { ProfileShape, type ProfileBody } from "../auth/shapes";

export const GET = (request: Request) => json(async () => ({ user: await currentUser(request) }));

export const PATCH = (request: Request) =>
  json(async () => {
    const user = await requireUser(request);
    return { user: await updateProfile(user.id, await readBody<ProfileBody>(request, ProfileShape)) };
  });
