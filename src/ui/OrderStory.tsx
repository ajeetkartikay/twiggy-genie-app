"use client";
/** The words around the delivery scene: what is happening now, how long is left, and what you can do. */
import { useState } from "react";
import type { TrackedOrder } from "@/commerce/orders";
import { CancelOrder } from "./CancelOrder";
import { lookFor, plain, type PaletteName } from "./stage/looks";

type Live = Exclude<TrackedOrder["status"], "CANCELLED">;
const STEPS: Live[] = ["ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const NAMES = ["Accepted", "Cooking", "On the way", "Here"];

export const STORY: Record<Live, { word: string; palette: PaletteName; line: (order: TrackedOrder, dish: string) => string }> = {
  PLACED: { word: "Order in", palette: "cream", line: (o) => `${o.restaurant.name} has your order.` },
  ACCEPTED: { word: "Accepted", palette: "saffron", line: (o) => `${o.restaurant.name} said yes and is getting things ready.` },
  PREPARING: { word: "Cooking", palette: "chilli", line: (_, dish) => `Your ${dish} is on the stove.` },
  OUT_FOR_DELIVERY: { word: "On the way", palette: "teal", line: (_, dish) => `Your ${dish} is packed and moving.` },
  DELIVERED: { word: "Enjoy", palette: "leaf", line: (o) => `Delivered to ${o.deliver_to}.` },
};

/** The big word takes turns between the step and the dish. */
export const storyWord = (status: Live, dish: string, turn: number) => (turn % 2 ? lookFor(dish).word : STORY[status].word);

/** Four bars that fill by themselves, from the order's own times. */
function Steps({ order }: { order: TrackedOrder }) {
  const [now] = useState(() => Date.now()); // fixed, because a running animation must not change its start
  const at = (name: string) => Date.parse(order.timeline.find((step) => step.status === name)!.at);
  const reached = STEPS.indexOf(order.status as Live);
  return (
    <ol className="story-steps">
      {STEPS.map((step, index) => {
        const [from, to] = [at(index === 0 ? "PLACED" : STEPS[index - 1]), at(step)];
        return (
          <li key={step} aria-current={index === reached ? "step" : undefined}>
            <i><b style={{ animationDuration: `${to - from}ms`, animationDelay: `${from - now}ms` }} /></i>{NAMES[index]}
          </li>
        );
      })}
    </ol>
  );
}

export function OrderStory({ order, dish, busy, onMap, onChat, onCancel, onRate, onReorder }: {
  order: TrackedOrder; dish: string; busy: boolean; /** Left out when there is no map to show. */ onMap?: () => void; onChat: () => void; onCancel: () => void; onRate: () => void; onReorder: () => void;
}) {
  const status = order.status as Live;
  return (
    <section className="story" aria-label="Your order">
      <div className="story-now">
        <h2 role="status">{STORY[status].line(order, plain(dish))}</h2>
        <p>{order.items.map((item) => `${item.quantity} × ${item.name}`).join(", ")}</p>
      </div>
      <Steps key={order.order_id} order={order} />
      <div className="story-do">
        {status === "DELIVERED" ? (
          <>
            <button className="button" onClick={onRate}>{order.rating === null ? "Rate your food" : "See your rating"}</button>
            <button className="button quiet" disabled={busy} onClick={onReorder}>Order this again</button>
          </>
        ) : (
          <>
            <strong className="story-eta">{order.minutes_left}<small> min</small></strong>
            {onMap && <button className="button" onClick={onMap}>Live map</button>}
            <button className="button quiet" onClick={onChat}>Chat</button>
            <CancelOrder order={order} busy={busy} onCancel={onCancel} />
          </>
        )}
      </div>
    </section>
  );
}
