/**
 * Turns a photo into an object with depth. A dish is a colour cut-out plus a small "shape" image:
 * red is the height of the food at that point, green is the number of the piece it belongs to.
 * Each piece becomes its own solid mesh, so the food can fall apart and land together.
 */
import * as THREE from "three";

const pause = () => new Promise<void>((next) => setTimeout(next));

export interface Piece { mesh: THREE.Mesh; home: THREE.Vector3; size: number }

const enum Side { Top, Under, WallTop, WallUnder }

const textures = new THREE.TextureLoader();
export async function loadColour(url: string): Promise<THREE.Texture> {
  const texture = await textures.loadAsync(url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Reads the pixels of an image, scaled to `size` by `size`. */
function pixels(image: CanvasImageSource, size: number): Uint8ClampedArray {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, size, size);
  return context.getImageData(0, 0, size, size).data;
}

export const foodMaterial = (map: THREE.Texture) => new THREE.MeshStandardMaterial({
  map, alphaTest: 0.45, roughness: 0.52, metalness: 0, envMapIntensity: 0.55, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.1,
});

/**
 * Builds the pieces of a dish. The food is 2 units wide, lies flat, and rises `height` units.
 * It rests after every few milliseconds of work, so an animation that is running stays smooth.
 */
export async function buildDish(colour: THREE.Texture, shape: HTMLImageElement, height: number, step: number): Promise<Piece[]> {
  const full = shape.width;
  const n = Math.floor(full / step);
  const shapeData = pixels(shape, full);
  const alphaData = pixels(colour.image as HTMLImageElement, full);
  const at = (i: number, j: number) => (Math.min(j, n - 1) * step * full + Math.min(i, n - 1) * step) * 4;
  const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < n && j < n && alphaData[at(i, j) + 3] > 60;
  const lift = (i: number, j: number) => (inside(i, j) ? (shapeData[at(i, j)] / 255) * height : 0);
  /** For a point just outside the food: which way the food is, so that the edge can be rounded and drawn in. */
  const inwards = (i: number, j: number): [number, number] => {
    if (inside(i, j)) return [0, 0];
    let x = 0, z = 0, count = 0;
    for (let b = -1; b <= 1; b += 1) for (let a = -1; a <= 1; a += 1) if (inside(i + a, j + b)) { x += a; z += b; count += 1; }
    return count ? [x / count, z / count] : [0, 0];
  };
  const pieceAt = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return 0;
    if (!inside(i, j) && !inside(i + 1, j) && !inside(i, j + 1) && !inside(i + 1, j + 1)) return 0;
    return Math.round(shapeData[at(i, j) + 1] / 8);
  };
  const cells = new Map<number, [number, number][]>();
  for (let j = 0; j < n - 1; j += 1) for (let i = 0; i < n - 1; i += 1) {
    const id = pieceAt(i, j);
    if (id) (cells.get(id) ?? cells.set(id, []).get(id)!).push([i, j]);
  }

  const span = 2 / n;
  const material = foodMaterial(colour);
  const pieces: Piece[] = [];
  // A handful of rice is a thin lump, not a slab cut down to the plate. Only the rim reaches the plate.
  const loose = cells.size >= 10;
  const floor = (i: number, j: number) => {
    const rim = !loose || [[-2, 0], [2, 0], [0, -2], [0, 2]].some(([a, b]) => !inside(i + a, j + b));
    return rim ? -0.012 : Math.max(-0.012, lift(i, j) - 0.075);
  };
  let since = performance.now();
  for (const [id, own] of cells) {
    if (own.length < 6) continue;
    if (performance.now() - since > 5) { await pause(); since = performance.now(); }
    const middle = own.reduce((sum, [i, j]) => [sum[0] + i, sum[1] + j], [0, 0]).map((v) => (v / own.length) * span - 1);
    const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
    const known = new Map<number, number>();
    const vertex = (i: number, j: number, side: Side, nx = 0, nz = 0) => {
      const key = (((j * n + i) * 4 + side) * 3 + nx + 1) * 3 + nz + 1;
      const old = known.get(key);
      if (old !== undefined) return old;
      const high = side === Side.Top || side === Side.WallTop;
      const [dx, dz] = inwards(i, j);
      position.push((i + dx * 0.55) * span - 1 - middle[0], high ? lift(i, j) : floor(i, j), (j + dz * 0.55) * span - 1 - middle[1]);
      if (side === Side.Top) {
        const slope = new THREE.Vector3(lift(i - 1, j) - lift(i + 1, j), 2 * span, lift(i, j - 1) - lift(i, j + 1)).normalize();
        normal.push(slope.x, slope.y, slope.z);
      } else if (side === Side.Under) normal.push(0, -1, 0);
      else normal.push(nx, 0, nz);
      uv.push((i + 0.5 + dx * 1.7 - nx * 0.8) / n, 1 - (j + 0.5 + dz * 1.7 - nz * 0.8) / n); // the sides take their colour from just inside the edge
      known.set(key, position.length / 3 - 1);
      return position.length / 3 - 1;
    };
    const wall = (a: [number, number], b: [number, number], nx: number, nz: number) => {
      const [p, q, r, s] = [vertex(...a, Side.WallTop, nx, nz), vertex(...b, Side.WallTop, nx, nz), vertex(...a, Side.WallUnder, nx, nz), vertex(...b, Side.WallUnder, nx, nz)];
      index.push(p, r, q, q, r, s);
    };
    for (const [i, j] of own) {
      const [a, b, c, d] = [vertex(i, j, Side.Top), vertex(i + 1, j, Side.Top), vertex(i, j + 1, Side.Top), vertex(i + 1, j + 1, Side.Top)];
      index.push(a, c, b, b, c, d);
      const [e, f, g, h] = [vertex(i, j, Side.Under), vertex(i + 1, j, Side.Under), vertex(i, j + 1, Side.Under), vertex(i + 1, j + 1, Side.Under)];
      index.push(e, f, g, f, h, g);
      if (pieceAt(i - 1, j) !== id) wall([i, j], [i, j + 1], -1, 0);
      if (pieceAt(i + 1, j) !== id) wall([i + 1, j + 1], [i + 1, j], 1, 0);
      if (pieceAt(i, j - 1) !== id) wall([i + 1, j], [i, j], 0, -1);
      if (pieceAt(i, j + 1) !== id) wall([i, j + 1], [i + 1, j + 1], 0, 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pieces.push({ mesh, home: new THREE.Vector3(middle[0], 0, middle[1]), size: Math.sqrt(own.length) * span });
  }
  return pieces;
}

/** Puffs a small cut-out, such as a leaf or a chilli, into a rounded solid. It is 1 unit wide. */
export function buildBit(colour: THREE.Texture, thickness: number): THREE.Mesh {
  const n = 40;
  const data = pixels(colour.image as HTMLImageElement, n);
  const mask = (i: number, j: number) => (i > 0 && j > 0 && i < n && j < n ? data[(j * n + i) * 4 + 3] / 255 : 0);
  const height = Array.from({ length: (n + 1) ** 2 }, (_, k) => {
    const [i, j] = [k % (n + 1), Math.floor(k / (n + 1))];
    let sum = 0;
    for (let y = -4; y <= 4; y += 1) for (let x = -4; x <= 4; x += 1) sum += mask(i + x, j + y);
    return Math.sqrt(Math.max(0, sum / 81 - 0.3) / 0.7) * thickness * 0.2 + 0.004;
  });
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  for (const side of [1, -1]) {
    const start = position.length / 3;
    for (let j = 0; j <= n; j += 1) for (let i = 0; i <= n; i += 1) {
      position.push(i / n - 0.5, side * height[j * (n + 1) + i], j / n - 0.5);
      uv.push(i / n, 1 - j / n);
    }
    for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) {
      const [a, b, c, d] = [0, 1, n + 1, n + 2].map((k) => start + j * (n + 1) + i + k);
      if (side > 0) index.push(a, c, b, b, c, d); else index.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, foodMaterial(colour));
  mesh.castShadow = true;
  return mesh;
}
