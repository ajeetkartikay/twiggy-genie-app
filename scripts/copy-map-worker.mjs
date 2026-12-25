// The map draws its tiles in a web worker. Browsers load a worker from a plain URL,
// so its two files are copied to public/map after every install.
import { cp, mkdir } from "node:fs/promises";

await mkdir("public/map", { recursive: true });
for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  await cp(`node_modules/maplibre-gl/dist/${file}`, `public/map/${file}`);
}
