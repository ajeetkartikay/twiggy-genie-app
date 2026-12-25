/** POST /api/genie {message}: one chat turn, streamed as server-sent events. GET returns the history. */
import { z } from "zod";
import { rateLimit } from "@/auth";
import { loadConversation, resetConversation } from "@/agent/conversation";
import type { GenieEvent } from "@/agent/events";
import { runGenie, type BrainChoice } from "@/agent/genie";
import { errorResponse, json, readBody, requireUser } from "../respond";

export const maxDuration = 120;

const Body = z.object({
  message: z.string().trim().min(1).max(500),
  /** Evals can ask for the built-in brain to compare it with the models. */
  brain: z.enum(["auto", "rules"]).default("auto"),
});

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    await rateLimit(request, "genie", 30, 60, user.id);
    const { message, brain } = await readBody<{ message: string; brain: BrainChoice }>(request, Body);

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const emit = (event: GenieEvent) => {
          try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); } catch { /* the browser left, finish the turn anyway */ }
        };
        try {
          await runGenie(user, message, emit, brain);
        } catch (error) {
          console.error("Genie failed:", error);
          emit({ type: "error", message: "Something went wrong on our side. Your cart is safe, please try again." });
        }
        try { controller.close(); } catch { /* already closed */ }
      },
    });
    return new Response(stream, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = (request: Request) =>
  json(async () => ({ history: (await loadConversation((await requireUser(request)).id)).history }));

export const DELETE = (request: Request) =>
  json(async () => {
    await resetConversation((await requireUser(request)).id);
    return { ok: true };
  });
