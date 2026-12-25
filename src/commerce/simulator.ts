/**
 * The order-status simulator.
 *
 * When an order is placed we write down the moment it will reach each status. Reading an
 * order compares that plan with the clock. There is no background worker, so tracking
 * keeps working on serverless hosting and after a restart.
 */
import { travelMinutes, type Point } from "./places";

export type OrderStatus = "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
export interface TimelineStep { status: OrderStatus; at: string }

const SECONDS_PER_MINUTE = Number(process.env.SIM_SECONDS_PER_MINUTE ?? 3);
// Fixed real-time gaps, so a person has time to cancel before cooking starts.
const ACCEPT_AFTER_SECONDS = 15;
const COOK_AFTER_SECONDS = 40;

export function planTimeline(restaurant: Point, user: Point, prepMinutes: number, now = new Date()) {
  const travel = travelMinutes(restaurant, user);
  const pickup = COOK_AFTER_SECONDS + prepMinutes * SECONDS_PER_MINUTE;
  const at = (seconds: number) => new Date(now.getTime() + seconds * 1000).toISOString();
  const timeline: TimelineStep[] = [
    { status: "PLACED", at: at(0) },
    { status: "ACCEPTED", at: at(ACCEPT_AFTER_SECONDS) },
    { status: "PREPARING", at: at(COOK_AFTER_SECONDS) },
    { status: "OUT_FOR_DELIVERY", at: at(pickup) },
    { status: "DELIVERED", at: at(pickup + travel * SECONDS_PER_MINUTE) },
  ];
  return { timeline, eta_minutes: prepMinutes + travel };
}

export function currentStatus(timeline: TimelineStep[], now: Date): OrderStatus {
  const reached = timeline.filter((step) => Date.parse(step.at) <= now.getTime());
  return reached[reached.length - 1]?.status ?? "PLACED";
}
