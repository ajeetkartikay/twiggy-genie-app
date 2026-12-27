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

/**
 * When each status begins, in real seconds after ordering. There is a full minute to cancel,
 * and a whole delivery takes about two and a half: long enough to watch the rider come. The ETA in minutes
 * stays the realistic one, and `minutesLeft` counts it down at this faster pace.
 */
const BEGINS_AT = { PLACED: 0, ACCEPTED: 15, PREPARING: 60, OUT_FOR_DELIVERY: 90, DELIVERED: 155 };

export function planTimeline(restaurant: Point, user: Point, prepMinutes: number, now = new Date()) {
  const timeline = Object.entries(BEGINS_AT).map(([status, seconds]) => (
    { status, at: new Date(now.getTime() + seconds * 1000).toISOString() } as TimelineStep
  ));
  return { timeline, eta_minutes: prepMinutes + travelMinutes(restaurant, user) };
}

/** The realistic minutes left. The ride counts down its own share, and the kitchen the rest. */
export function minutesLeft(timeline: TimelineStep[], etaMinutes: number, rideMinutes: number, now = Date.now()): number {
  const at = (status: OrderStatus) => Date.parse(timeline.find((step) => step.status === status)!.at);
  const share = (from: number, to: number) => Math.min(1, Math.max(0, (to - now) / (to - from))); // 1 at the start, 0 at the end
  const kitchen = share(at("PLACED"), at("OUT_FOR_DELIVERY")) * (etaMinutes - rideMinutes);
  const ride = share(at("OUT_FOR_DELIVERY"), at("DELIVERED")) * rideMinutes;
  return Math.max(1, Math.ceil(kitchen + ride));
}

export function currentStatus(timeline: TimelineStep[], now: Date): OrderStatus {
  const reached = timeline.filter((step) => Date.parse(step.at) <= now.getTime());
  return reached[reached.length - 1]?.status ?? "PLACED";
}
