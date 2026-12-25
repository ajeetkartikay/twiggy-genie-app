/** Where the rider is on the route, from the clock alone. */
import type { TimelineStep } from "@/commerce/simulator";

type LngLat = [number, number];

/** Metres between neighbouring points. A flat approximation is exact enough inside a city. */
const metres = (a: LngLat, b: LngLat) =>
  Math.hypot((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 111_320;

export interface Path { line: LngLat[]; /** Distance from the start to each point. */ reached: number[]; total: number }

export function measure(line: LngLat[]): Path {
  const reached = [0];
  for (let i = 1; i < line.length; i++) reached.push(reached[i - 1] + metres(line[i - 1], line[i]));
  return { line, reached, total: reached[reached.length - 1] };
}

/** The point at `share` (0 to 1) of the route, its direction in degrees, and the line behind it. */
export function along(path: Path, share: number) {
  const target = path.total * Math.min(1, Math.max(0, share));
  let i = path.reached.findIndex((d) => d >= target);
  if (i < 1) i = 1;
  const step = path.reached[i] - path.reached[i - 1] || 1;
  const t = (target - path.reached[i - 1]) / step;
  const [a, b] = [path.line[i - 1], path.line[i]];
  const point: LngLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return { point, behind: [...path.line.slice(0, i), point], left: path.total - target };
}

/** 0 at the kitchen door, 1 at yours. */
export function rideShare(timeline: TimelineStep[], now = Date.now()): number {
  const at = (status: string) => Date.parse(timeline.find((step) => step.status === status)!.at);
  const [start, end] = [at("OUT_FOR_DELIVERY"), at("DELIVERED")];
  return Math.min(1, Math.max(0, (now - start) / (end - start)));
}
