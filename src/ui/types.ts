import type { Preview, TrackedOrder } from "@/commerce/orders";

export interface Step { id: string; label: string; summary?: string; ok?: boolean; ms?: number; shielded?: boolean }

export type Entry =
  | { id: string; role: "user"; text: string }
  | {
      id: string; role: "genie"; text: string; steps: Step[]; done: boolean;
      options?: string[]; preview?: Preview; stage?: 1 | 2; order?: TrackedOrder; brain?: string; ms?: number; failed?: boolean;
    };
export type GenieEntry = Extract<Entry, { role: "genie" }>;
