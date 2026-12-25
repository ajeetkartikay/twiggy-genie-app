/**
 * The street map: free vector tiles from OpenFreeMap, repainted in Twiggy's colours.
 * No key and no account. The credits in the corner are required by the map data's licence.
 */
import * as maplibre from "maplibre-gl";
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";

maplibre.setWorkerUrl("/map/maplibre-gl-worker.mjs");

const STYLE = "https://tiles.openfreemap.org/styles/positron";

interface Palette { ground: string; water: string; park: string; building: string; road: string; main: string; edge: string; text: string; halo: string }
const DAY: Palette = { ground: "#fdf1d6", water: "#a5d6e6", park: "#cfe3a8", building: "#f0d9ae", road: "#ffffff", main: "#ffd97a", edge: "#ecd29a", text: "#5a3c0c", halo: "#fff8e6" };
const NIGHT: Palette = { ground: "#1f1638", water: "#14365c", park: "#20423d", building: "#3d2d63", road: "#46366c", main: "#7a5fa8", edge: "#2a1f49", text: "#e3d7f2", halo: "#1a1230" };

export const isNight = () => document.documentElement.dataset.sky === "night";

function repaint(layer: LayerSpecification, c: Palette): LayerSpecification {
  const id = layer.id;
  const source = "source-layer" in layer ? layer["source-layer"] : "";
  const paint: Record<string, unknown> = { ...layer.paint };
  if (layer.type === "background") paint["background-color"] = c.ground;
  if (layer.type === "fill") {
    paint["fill-color"] = source === "water" ? c.water : source === "park" || /wood|park/.test(id) ? c.park : source === "building" ? c.building : c.ground;
    delete paint["fill-pattern"];
    delete paint["fill-outline-color"];
  }
  if (layer.type === "line") paint["line-color"] = source === "waterway" ? c.water : /casing/.test(id) ? c.edge : /major|motorway/.test(id) ? c.main : /railway|boundary/.test(id) ? c.edge : c.road;
  if (layer.type === "symbol") Object.assign(paint, { "text-color": c.text, "text-halo-color": c.halo, "text-halo-width": 1.4 });
  return { ...layer, paint } as LayerSpecification;
}

let original: Promise<StyleSpecification> | undefined;

async function twiggyStyle(): Promise<StyleSpecification> {
  original ??= fetch(STYLE).then((r) => { if (!r.ok) throw new Error("No map style"); return r.json(); });
  const style = await original.catch((error) => { original = undefined; throw error; });
  const colors = isNight() ? NIGHT : DAY;
  const layers = style.layers.filter((l) => l.id !== "building" && !/shield|boundary/.test(l.id)).map((l) => repaint(l, colors));
  const firstLabel = layers.findIndex((l) => l.type === "symbol");
  const buildings: LayerSpecification = {
    id: "buildings-3d", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 13.5,
    paint: { "fill-extrusion-color": colors.building, "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6], "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-opacity": 0.85 },
  };
  layers.splice(firstLabel < 0 ? layers.length : firstLabel, 0, buildings);
  return { ...style, layers };
}

/** Makes a map, or throws when tiles or WebGL are not available, so the caller can show something else. */
export async function openMap(container: HTMLElement, options: Partial<maplibre.MapOptions>): Promise<maplibre.Map> {
  const map = new maplibre.Map({ container, style: await twiggyStyle(), attributionControl: { compact: true }, ...options });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { map.remove(); reject(new Error("The map took too long.")); }, 15_000);
    map.once("load", () => { clearTimeout(timer); resolve(); });
  });
  // The credits stay readable for a while, then fold into the "i" button to free the map.
  setTimeout(() => container.querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show"), 6000);
  return map;
}
export const repaintMap = async (map: maplibre.Map) => map.setStyle(await twiggyStyle());

export { maplibre };
