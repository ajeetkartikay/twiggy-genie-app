"use client";
/** The latest order, and what to do next: follow it, rate it, or order it again. */
import { motion } from "motion/react";
import { useState } from "react";
import type { TrackedOrder } from "@/commerce/orders";
import { DISLIKED, LIKED } from "@/commerce/review-tags";
import { api } from "./api";
import { Star } from "./icons";
import { Tracker } from "./Tracker";

const FOOD_WORDS = ["", "Not good", "Could be better", "It was fine", "Really good", "Loved it"];

/** Five stars as radio buttons, so the arrow keys work too. */
export function Stars({ name, label, value, onChange }: { name: string; label: string; value: number; onChange: (stars: number) => void }) {
  const [hover, setHover] = useState(0);
  return (
    <fieldset className="stars" onPointerLeave={() => setHover(0)}>
      <legend>{label}</legend>
      <div>
        {[1, 2, 3, 4, 5].map((stars) => (
          <label key={stars} data-on={stars <= (hover || value)} onPointerEnter={(e) => e.pointerType === "mouse" && setHover(stars)}>
            <input type="radio" name={name} aria-label={`${stars} out of 5`} checked={value === stars} onChange={() => onChange(stars)} /><Star />
          </label>
        ))}
        <output>{name === "food" ? FOOD_WORDS[hover || value] : ""}</output>
      </div>
    </fieldset>
  );
}

function Review({ order, onSaved }: { order: TrackedOrder; onSaved: (order: TrackedOrder) => void }) {
  const [food, setFood] = useState(order.rating ?? 0);
  const [delivery, setDelivery] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      onSaved(await api<TrackedOrder>(`/api/orders/${order.order_id}/review`, { body: { food, tags, comment, ...(delivery > 0 && { delivery }) } }));
    } catch (error) {
      setProblem((error as Error).message);
      setSaving(false);
    }
  };

  return (
    <form className="review" onSubmit={save}>
      <Stars name="food" label="How was the food?" value={food} onChange={(stars) => { setFood(stars); setTags([]); }} />
      {food > 0 && (
        <motion.div className="review-more" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}>
          <div className="chips">
            {(food >= 4 ? LIKED : DISLIKED).map((tag) => (
              <label key={tag} className="chip choice"><input type="checkbox" checked={tags.includes(tag)} onChange={() => setTags(tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag])} />{tag}</label>
            ))}
          </div>
          <Stars name="delivery" label="And the delivery?" value={delivery} onChange={setDelivery} />
          <label className="review-words">Anything to tell other diners?
            <textarea rows={2} maxLength={280} value={comment} placeholder="Shown with your first name" onChange={(e) => setComment(e.target.value)} />
          </label>
          {problem && <p className="form-problem" role="alert">{problem}</p>}
          <button className="button" disabled={saving}>Post review</button>
        </motion.div>
      )}
    </form>
  );
}

export function OrderCard({ order, busy, onCancel, onReviewed, onReorder, onBrowse, onMap }: {
  order: TrackedOrder; busy: boolean; onCancel: () => void; onReviewed: (order: TrackedOrder) => void; onReorder: () => void; onBrowse: () => void;
  /** Left out when the map is already on screen, or can't be shown. */ onMap?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const finished = order.status === "DELIVERED" || order.status === "CANCELLED";
  const reviewing = order.status === "DELIVERED" && (order.rating === null || editing);
  return (
    <motion.section layout="position" className="card order-card" aria-label="Your order" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
      <Tracker order={order} />
      {reviewing && <Review key={order.order_id} order={order} onSaved={(saved) => { setEditing(false); onReviewed(saved); }} />}
      {order.status === "DELIVERED" && !reviewing && (
        <p className="rated"><span role="img" aria-label={`You gave ${order.rating} out of 5`}>{[1, 2, 3, 4, 5].map((n) => <span key={n} data-on={n <= order.rating!}><Star /></span>)}</span> Thanks for rating {order.restaurant.name}. <button className="link" onClick={() => setEditing(true)}>Change</button></p>
      )}
      <div className="order-actions">
        {finished ? (
          <>
            <button className={`button ${reviewing ? "quiet" : ""}`} disabled={busy} onClick={onReorder}>Order this again</button>
            <button className="button quiet" onClick={onBrowse}>Find something else</button>
          </>
        ) : (
          <>
            {onMap && <button className="button" onClick={onMap}>Follow on the map</button>}
            {order.can_cancel && <button className="button quiet" disabled={busy} onClick={onCancel}>Cancel order</button>}
          </>
        )}
      </div>
    </motion.section>
  );
}
