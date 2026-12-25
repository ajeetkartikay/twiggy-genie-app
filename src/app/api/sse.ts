/** Sends a value whenever it changes, by checking the database on a short interval. */
const LIFETIME_MS = 4 * 60_000; // below the hosting limit. EventSource reconnects by itself.

export function streamChanges<T>(request: Request, read: () => Promise<T>, everyMs: number, isLast: (value: T) => boolean = () => false): Response {
  const encoder = new TextEncoder();
  const stop = AbortSignal.any([request.signal, AbortSignal.timeout(LIFETIME_MS)]);
  const stream = new ReadableStream({
    async start(controller) {
      let previous = "";
      try {
        while (!stop.aborted) {
          const value = await read();
          const next = JSON.stringify(value);
          controller.enqueue(encoder.encode(next === previous ? ": still here\n\n" : `data: ${next}\n\n`));
          previous = next;
          if (isLast(value)) break;
          await new Promise((resolve) => setTimeout(resolve, everyMs));
        }
        controller.close();
      } catch {
        try { controller.close(); } catch { /* the browser closed it first */ }
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
}
