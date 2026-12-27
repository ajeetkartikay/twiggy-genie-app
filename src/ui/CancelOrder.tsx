"use client";
/** Cancel, with the seconds that are left. Once the kitchen starts, it says why the button is gone. */
import { useEffect, useState } from "react";
import type { TrackedOrder } from "@/commerce/orders";

const secondsLeft = (order: TrackedOrder) =>
  Math.max(1, Math.ceil((Date.parse(order.timeline.find((step) => step.status === "PREPARING")!.at) - Date.now()) / 1000));

export function CancelOrder({ order, busy, onCancel, quiet }: { order: TrackedOrder; busy: boolean; onCancel: () => void; /** Leaves out the "too late" line. */ quiet?: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!order.can_cancel) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [order.can_cancel]);

  if (order.can_cancel) {
    return <button className="button quiet cancel" disabled={busy} onClick={onCancel}>Cancel order <span aria-hidden>{secondsLeft(order)}s</span></button>;
  }
  return quiet ? null : <p className="too-late">Too late to cancel, the kitchen has started.</p>;
}
