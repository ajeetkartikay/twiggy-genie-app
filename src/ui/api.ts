/** Small typed helpers for calling the Twiggy API from the browser. */
import type { GenieEvent } from "@/agent/events";

export class ApiError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) { super(message); }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(path, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    ...(options.body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(options.body) }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(data?.error?.message ?? "Something went wrong. Please try again.", data?.error?.code ?? "unknown", response.status);
  }
  return data as T;
}

/** Sends one message and calls `onEvent` for each event as it arrives. */
export async function streamGenie(message: string, onEvent: (event: GenieEvent) => void): Promise<void> {
  const response = await fetch("/api/genie", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }),
  });
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null);
    throw new ApiError(data?.error?.message ?? "Genie can't be reached. Please try again.", data?.error?.code ?? "unknown", response.status);
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += value;
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop()!; // the last piece may be half an event
    for (const chunk of chunks) if (chunk.startsWith("data: ")) onEvent(JSON.parse(chunk.slice(6)));
  }
}

export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;
