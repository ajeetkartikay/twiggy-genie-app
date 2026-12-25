"use client";
/** A live delivery, drawn as a road from the kitchen to the door. */
import { useEffect, useRef, useState } from "react";
import type { TrackedOrder } from "@/commerce/orders";
import { rupees } from "./api";

const WORDS: Record<TrackedOrder["status"], string> = {
  PLACED: "Sent to the kitchen", ACCEPTED: "The kitchen said yes", PREPARING: "On the stove",
  OUT_FOR_DELIVERY: "On the way to you", DELIVERED: "Delivered. Enjoy!", CANCELLED: "Cancelled",
};
const ROAD = "M26 74 C 90 74, 92 24, 160 30 S 250 92, 314 62 S 372 26, 394 30";

export function Tracker({ order, onCancel }: { order: TrackedOrder; onCancel?: () => void }) {
  const road = useRef<SVGPathElement>(null);
  const rider = useRef<SVGGElement>(null);
  const travelled = useRef<SVGPathElement>(null);
  const [cookShare, setCookShare] = useState(0);
  const { status, timeline } = order;

  useEffect(() => {
    const at = (name: string) => Date.parse(timeline.find((step) => step.status === name)!.at);
    const share = (from: number, to: number) => Math.min(1, Math.max(0, (Date.now() - from) / (to - from)));
    let frame = 0;
    const draw = () => {
      if (!road.current || !rider.current || !travelled.current) return;
      const length = road.current.getTotalLength();
      const progress = status === "CANCELLED" ? 0 : share(at("OUT_FOR_DELIVERY"), at("DELIVERED"));
      const point = road.current.getPointAtLength(progress * length);
      rider.current.setAttribute("transform", `translate(${point.x} ${point.y})`);
      travelled.current.style.strokeDasharray = `${progress * length} ${length}`;
      setCookShare(Math.round(share(at("PLACED"), at("OUT_FOR_DELIVERY")) * 50) / 50);
      if (status !== "DELIVERED" && status !== "CANCELLED") frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [status, timeline]);

  return (
    <section className={`card tracker ${status === "CANCELLED" ? "is-off" : ""}`} aria-label="Order tracking">
      <div className="tracker-head">
        <strong role="status">{WORDS[status]}</strong>
        {order.minutes_left > 0 && <span className="tracker-eta">{order.minutes_left} min</span>}
      </div>
      <svg viewBox="0 0 420 104" className="road" aria-hidden>
        <path d={ROAD} className="road-base" />
        <path d={ROAD} className="road-dash" />
        <path d={ROAD} ref={travelled} className="road-done" />
        <path d={ROAD} ref={road} fill="none" />
        <g transform="translate(26 74)">
          <circle r="17" className="stop" />
          <circle r="17" className="stop-progress" pathLength={1} strokeDasharray={`${cookShare} 1`} transform="rotate(-90)" />
          <path d="M-7 -1h14v3a5 5 0 0 1-5 5h-4a5 5 0 0 1-5-5zM-9 -1h18M-3 -6v2M3 -6v2" className="stop-icon" />
        </g>
        <g transform="translate(394 30)">
          <circle r="17" className="stop" />
          <path d="M-7 0L0 -7l7 7M-5 -1.500v7h10v-7" className="stop-icon" />
        </g>
        <g ref={rider} style={{ opacity: status === "OUT_FOR_DELIVERY" ? 1 : 0 }} className="rider">
          <circle r="15" />
          <path d="M-8 4h9l3-8h3M1 4l-2-5h-6M8 -4l2 8" />
          <circle cx="-6" cy="5" r="2.5" className="wheel" /><circle cx="8" cy="5" r="2.5" className="wheel" />
        </g>
      </svg>
      <p className="tracker-foot">
        {order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")} from {order.restaurant.name}. {rupees(order.total)} to {order.deliver_to}.
      </p>
      {order.can_cancel && onCancel && <button className="link" onClick={onCancel}>Cancel order</button>}
    </section>
  );
}
