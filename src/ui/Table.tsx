"use client";
/**
 * The table: every dish in the cart, photographed, on its own plate.
 * On the homepage one plate rolls out as the next one rolls in.
 */
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { useEffect } from "react";
import type { TrackedOrder } from "@/commerce/orders";
import { photoFor } from "./food/photos";

export interface TableDish { key: string; name: string; quantity: number }

const MAX_PLATES = 8;

/** Where plate `index` of `count` stands, in percent of a square table. */
function seat(index: number, count: number): { x: number; y: number; size: number } {
  if (count === 1) return { x: 50, y: 50, size: 88 };
  const [reach, size] = count === 2 ? [22, 58] : count <= 4 ? [27, 49] : count <= 6 ? [33, 37] : [36, 29];
  const angle = (index / count) * Math.PI * 2 - (count === 4 ? (3 * Math.PI) / 4 : Math.PI / 2 + (count === 2 ? 0.8 : 0));
  return { x: 50 + Math.cos(angle) * reach, y: 50 + Math.sin(angle) * reach, size };
}

const Steam = () => <span className="steam" aria-hidden><i /><i /><i /></span>;

/** The whole delivery as a ring around the plate. The browser runs it, from the order's own times. */
function Ring({ order }: { order: TrackedOrder }) {
  const at = (status: string) => Date.parse(order.timeline.find((step) => step.status === status)!.at);
  const [start, end] = [at("PLACED"), at("DELIVERED")];
  return (
    <svg className="ring" viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="50" r="48.6" />
      <circle key={order.order_id} cx="50" cy="50" r="48.6" pathLength={1} className="ring-done"
        style={{ animationDuration: `${end - start}ms`, animationDelay: `${start - Date.now()}ms` }} />
    </svg>
  );
}

export function Table({ dishes, showcase = false, order, upNext }: {
  dishes: TableDish[]; showcase?: boolean; /** Set while a delivery is running. */ order?: TrackedOrder | null; /** Loaded early, so the next plate never arrives empty. */ upNext?: string;
}) {
  const still = useReducedMotion();
  const [tiltX, tiltY] = [useMotionValue(0), useMotionValue(0)];
  const spring = { stiffness: 90, damping: 18 };
  const [rotateX, rotateY] = [useSpring(tiltX, spring), useSpring(tiltY, spring)];
  const lean = (event: React.PointerEvent<HTMLDivElement>) => {
    if (still || event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    tiltY.set(((event.clientX - box.left) / box.width - 0.5) * 12);
    tiltX.set((0.5 - (event.clientY - box.top) / box.height) * 12);
  };
  const rest = () => { tiltX.set(0); tiltY.set(0); };

  useEffect(() => {
    const next = upNext && photoFor(upNext);
    if (next) new Image().src = next.large;
  }, [upNext]);

  const plates = dishes.slice(0, MAX_PLATES);
  const arrive = still ? { opacity: 0 } : showcase ? { opacity: 0, x: "70%", rotate: 110, scale: 0.72 } : { opacity: 0, y: "-45%", rotate: -24, scale: 1.25 };
  const leave = still ? { opacity: 0 } : showcase ? { opacity: 0, x: "-70%", rotate: -110, scale: 0.72 } : { opacity: 0, scale: 0.6 };

  return (
    <div className="table" onPointerMove={lean} onPointerLeave={rest} aria-hidden>
      <motion.div className="table-top" style={{ rotateX, rotateY }}>
        <AnimatePresence>
          {plates.map((dish, index) => {
            const { x, y, size } = seat(index, plates.length);
            const photo = photoFor(dish.name);
            return (
              <motion.div key={dish.key} className="seat" initial={{ left: `${x}%`, top: `${y}%`, width: `${size}%` }}
                animate={{ left: `${x}%`, top: `${y}%`, width: `${size}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }}>
                <motion.div className="dish" initial={arrive} animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }} exit={leave}
                  transition={showcase ? { duration: 1.05, ease: [0.3, 0.75, 0.2, 1] } : { type: "spring", stiffness: 150, damping: 17 }}>
                  {photo && <img src={photo.large} alt="" draggable={false} />}
                </motion.div>
                {photo?.hot && !still && <Steam />}
                {dish.quantity > 1 && <motion.b key={dish.quantity} className="dish-count" initial={{ scale: 1.5 }} animate={{ scale: 1 }}>× {dish.quantity}</motion.b>}
              </motion.div>
            );
          })}
        </AnimatePresence>
        {order && plates.length > 0 && <Ring order={order} />}
      </motion.div>
    </div>
  );
}
