"use client";
/** The delivery on a real street map: the kitchen, your door, the road between them and the rider. */
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as StreetMap, Marker } from "maplibre-gl";
import type { TrackedOrder } from "@/commerce/orders";
import type { Route } from "@/commerce/route";
import { api } from "../api";
import { isNight, maplibre, openMap } from "./base";
import { along, measure, rideShare, type Path } from "./travel";

const ICONS = {
  kitchen: '<path d="M4 10h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6zM2 10h20M9 4v3M15 4v3"/>',
  home: '<path d="M3 11.500L12 4l9 7.500M6 10v10h12V10"/>',
  rider: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M9 17h6l3-9h-3M11 17l-1-6H4M18 8l1 6"/>',
};
function pin(kind: keyof typeof ICONS, label: string) {
  const element = document.createElement("div");
  element.className = `pin pin-${kind}`;
  element.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[kind]}</svg>`;
  const text = document.createElement("span"); // textContent, because restaurant names are not our words
  text.textContent = label;
  element.append(text);
  return element;
}
const feature = (coordinates: [number, number][]) => ({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates } });

export default function LiveMap({ order, onFail }: { order: TrackedOrder; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(order);
  latest.current = order;
  const [caption, setCaption] = useState("");
  const [onRoads, setOnRoads] = useState(true);
  const fail = useRef(onFail);
  fail.current = onFail;

  useEffect(() => {
    let map: StreetMap | undefined;
    let frame = 0;
    let closed = false;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

    (async () => {
      const route = await api<Route>(`/api/orders/${order.order_id}/route-map`);
      if (closed) return;
      const path: Path = measure(route.line);
      setOnRoads(route.on_roads);
      const bounds = (line: [number, number][]) => line.reduce((b, p) => b.extend(p), new maplibre.LngLatBounds(line[0], line[0]));
      const padding = () => { const s = Math.min(box.current!.clientWidth, box.current!.clientHeight); return { top: Math.max(130, s * 0.2), bottom: s * 0.16, left: s * 0.16, right: s * 0.16 }; };

      map = await openMap(box.current!, { bounds: bounds(route.line), fitBoundsOptions: { padding: padding(), pitch: 45 }, pitch: 45, attributionControl: { compact: true, customAttribution: "Route by OSRM" } });
      if (closed) return map.remove();

      map.addSource("route", { type: "geojson", data: feature(route.line) });
      map.addSource("done", { type: "geojson", data: feature([route.line[0], route.line[0]]) });
      const round = { "line-cap": "round" as const, "line-join": "round" as const };
      const label = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
      map.addLayer({ id: "route-edge", type: "line", source: "route", layout: round, paint: { "line-color": isNight() ? "#140c27" : "#1f1206", "line-width": 10 } }, label);
      map.addLayer({ id: "route", type: "line", source: "route", layout: round, paint: { "line-color": isNight() ? "#fff3d6" : "#fffdf7", "line-width": 6 } }, label);
      map.addLayer({ id: "done", type: "line", source: "done", layout: round, paint: { "line-color": "#ff6b0f", "line-width": 6 } }, label);

      new maplibre.Marker({ element: pin("kitchen", order.restaurant.name), anchor: "bottom" }).setLngLat(route.from).addTo(map);
      new maplibre.Marker({ element: pin("home", "You"), anchor: "bottom" }).setLngLat(route.to).addTo(map);
      const rider: Marker = new maplibre.Marker({ element: pin("rider", ""), anchor: "center" }).setLngLat(route.from);

      let mine = false; // once the person moves the map, it stays where they put it
      for (const event of ["dragstart", "wheel", "touchstart"] as const) map.on(event, () => { mine = true; });

      let framed = 0;
      let drawn = 0;
      const draw = (time: number) => {
        frame = requestAnimationFrame(draw);
        if (time - drawn < 33) return; // 30 frames a second is smooth, and easy on a phone battery
        drawn = time;
        const now = latest.current;
        const share = rideShare(now.timeline);
        const riding = now.status !== "CANCELLED" && share > 0;
        const { point, behind, left } = along(path, share);
        if (riding) {
          rider.setLngLat(point).addTo(map!);
          (map!.getSource("done") as GeoJSONSource).setData(feature(behind));
        }
        setCaption(now.status === "CANCELLED" ? "Cancelled" : share >= 1 ? "At your door" : riding ? `${left >= 950 ? `${(left / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(left / 10) * 10)} m`} away` : `${(path.total / 1000).toFixed(1)} km from the kitchen to you`);
        // Every few seconds, frame what is left of the ride.
        if (riding && share < 0.97 && !mine && time - framed > 5000) {
          framed = time;
          const rest = path.line.filter((_, i) => path.reached[i] >= share * path.total);
          map!.fitBounds(bounds([point, ...rest]), { padding: padding(), pitch: 50, maxZoom: 16, duration: calm ? 0 : 4500, linear: true });
        }
        if (now.status === "CANCELLED" || (share >= 1 && now.status === "DELIVERED")) cancelAnimationFrame(frame);
      };
      frame = requestAnimationFrame(draw);
    })().catch((error) => { console.warn("Map not available:", error); if (!closed) fail.current(); });

    return () => { closed = true; cancelAnimationFrame(frame); map?.remove(); };
  }, [order.order_id, order.restaurant.name]);

  return (
    <div className="live-map">
      <div ref={box} className="live-map-canvas" role="img" aria-label={`Map of the way from ${order.restaurant.name} to you`} />
      <p className="live-map-caption">
        <strong>{caption || "Finding the road"}</strong>
        <span>Simulated rider{onRoads ? " on real roads" : ""}. Time runs faster here.</span>
      </p>
    </div>
  );
}
