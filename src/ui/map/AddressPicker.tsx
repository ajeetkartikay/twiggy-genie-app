"use client";
/** Choose the door: use this device's location, or slide the map under the pin. */
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Map as StreetMap } from "maplibre-gl";
import { CITIES, nearestArea, type Point } from "@/commerce/places";
import { openMap } from "./base";

export default function AddressPicker({ value, onChange }: { value: Point; onChange: (point: Point) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<StreetMap | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "off">("loading");
  const [note, setNote] = useState("");
  const [finding, setFinding] = useState(false);
  const report = useRef(onChange);
  report.current = onChange;
  const here = useRef(value);

  useEffect(() => {
    let closed = false;
    openMap(box.current!, { center: here.current, zoom: 14.5, pitch: 0, dragRotate: false }).then(
      (made) => {
        if (closed) return made.remove();
        map.current = made;
        setState("ready");
        // Only a move made by a person changes the address.
        made.on("moveend", (event) => {
          if (!("originalEvent" in event && event.originalEvent)) return;
          const { lat, lng } = made.getCenter();
          here.current = { lat, lng };
          setNote("");
          report.current(here.current);
        });
      },
      () => { if (!closed) setState("off"); },
    );
    return () => { closed = true; map.current?.remove(); map.current = null; };
  }, []);

  // The city or area was picked from a list, so bring the map there.
  useEffect(() => {
    if (value.lat === here.current.lat && value.lng === here.current.lng) return;
    here.current = value;
    map.current?.flyTo({ center: value, zoom: 14.5, duration: 1400 });
  }, [value]);

  const locate = () => {
    if (!navigator.geolocation) return setNote("This browser can't share a location. Move the map instead.");
    setFinding(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setFinding(false);
        const point = { lat: coords.latitude, lng: coords.longitude };
        if (!nearestArea(point)) return setNote(`Twiggy delivers in ${CITIES.join(", ")}. You seem to be outside them, so pick a city below.`);
        setNote("Found you. Slide the map if the pin is not on your door.");
        here.current = point;
        map.current?.flyTo({ center: point, zoom: 16.5, duration: 1800 });
        report.current(point);
      },
      (error) => { setFinding(false); setNote(error.code === error.PERMISSION_DENIED ? "Location is blocked in this browser. Move the map instead." : "Your location could not be found. Move the map instead."); },
      { enableHighAccuracy: true, timeout: 12_000 },
    );
  };

  return (
    <div className="picker">
      {state !== "off" && (
        <div className="picker-map">
          <div ref={box} className="picker-canvas" aria-label="Map. Slide it until the pin is on your door" />
          {state === "ready" && <svg className="picker-pin" viewBox="0 0 32 42" aria-hidden><path d="M16 1a15 15 0 0 1 15 15c0 11-15 25-15 25S1 27 1 16A15 15 0 0 1 16 1z" /><circle cx="16" cy="16" r="5.500" /></svg>}
        </div>
      )}
      <button type="button" className="button quiet wide" onClick={locate} disabled={finding}>{finding ? "Finding you" : "Use my current location"}</button>
      {note && <p role="status">{note}</p>}
    </div>
  );
}
