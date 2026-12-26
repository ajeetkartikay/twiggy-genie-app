/** What the food lands on: a hand-painted plate, a copper bowl, and the takeaway box. All drawn here, no model files. */
import * as THREE from "three";

function canvasTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Spins a profile into a solid, and stretches the texture evenly along it. */
function lathe(profile: [number, number][], around: number): THREE.LatheGeometry {
  const curve = new THREE.CatmullRomCurve3(profile.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, "centripetal");
  const points = curve.getSpacedPoints(90).map((p) => new THREE.Vector2(Math.max(p.x, 0.0001), p.y));
  return new THREE.LatheGeometry(points, around);
}

const petal = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, turn: number) => {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(w, -h * 0.25, w * 0.8, -h * 0.85, 0, -h);
  c.bezierCurveTo(-w * 0.8, -h * 0.85, -w, -h * 0.25, 0, 0);
  c.fill();
  c.restore();
};

/** A plate in the style of Jaipur blue pottery: white glaze, cobalt flowers, a copper lip. Radius 1. */
export function makePlate(): THREE.Mesh {
  const geometry = lathe([[0, 0], [0.3, 0], [0.56, 0.002], [0.64, 0.02], [0.7, 0.062], [0.78, 0.082], [0.9, 0.104], [0.985, 0.124], [1, 0.116], [0.985, 0.1], [0.8, 0.045], [0.64, -0.03], [0.6, -0.05], [0.56, -0.05], [0, -0.045]], 128);
  const REPEAT = 20;
  const tile = canvasTexture(256, 2048, (c) => {
    // The canvas runs from the middle of the plate (bottom) out over the rim and underneath (top).
    const out = (distance: number) => 2048 - distance * (2048 / 2.13);
    c.fillStyle = "#fffaf0";
    c.fillRect(0, 0, 256, 2048);
    const band = (from: number, to: number, colour: string) => { c.fillStyle = colour; c.fillRect(0, out(to), 256, out(from) - out(to)); };
    band(0.655, 0.667, "#14509c");
    band(0.676, 0.681, "#1aa3a8");
    band(0.955, 0.965, "#1aa3a8");
    band(0.974, 0.99, "#14509c");
    band(1.0, 1.06, "#b86f35");
    const base = out(0.7);
    const tall = out(0.7) - out(0.94);
    c.fillStyle = "#14509c";
    for (const x of [0, 256]) for (const turn of [-0.75, -0.38, 0, 0.38, 0.75]) petal(c, x, base - 14, 17, tall * (turn === 0 ? 0.92 : 0.74), turn);
    c.fillStyle = "#1aa3a8";
    petal(c, 128, base - 6, 24, tall * 0.55, 0);
    petal(c, 128, base - 6, 15, tall * 0.42, -0.8);
    petal(c, 128, base - 6, 15, tall * 0.42, 0.8);
    c.fillStyle = "#f3a51c";
    for (const [x, y, r] of [[0, base - 12, 14], [256, base - 12, 14], [128, base - tall * 0.74, 9], [128, base - tall * 0.92, 5]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
  });
  tile.wrapS = THREE.RepeatWrapping;
  tile.repeat.set(REPEAT, 1);
  const plate = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ map: tile, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.12, envMapIntensity: 0.62, side: THREE.DoubleSide }));
  plate.castShadow = plate.receiveShadow = true;
  return plate;
}

/** A hammered copper bowl. Its mouth has a radius of 1, and the food sits 0.12 below it. */
export function makeBowl(): THREE.Mesh {
  const geometry = lathe([[0, 0.03], [0.4, 0.035], [0.72, 0.14], [0.9, 0.34], [0.965, 0.56], [1.03, 0.6], [1.05, 0.585], [1.0, 0.54], [0.95, 0.32], [0.76, 0.09], [0.5, 0], [0, 0]], 96);
  const dents = canvasTexture(512, 512, (c) => {
    c.fillStyle = "#808080";
    c.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 12; row += 1) for (let k = 0; k < 12; k += 1) {
      const [x, y] = [((k + (row % 2) / 2) * 512) / 12, (row * 512) / 12 + 21];
      for (const dx of [0, 512, -512]) {
        const glow = c.createRadialGradient(x + dx, y, 0, x + dx, y, 24);
        glow.addColorStop(0, "#3c3c3c");
        glow.addColorStop(1, "#80808000");
        c.fillStyle = glow;
        c.fillRect(x + dx - 24, y - 24, 48, 48);
      }
    }
  });
  dents.colorSpace = THREE.NoColorSpace;
  dents.wrapS = dents.wrapT = THREE.RepeatWrapping;
  dents.repeat.set(4, 1.4);
  const bowl = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xd98a52, metalness: 1, roughness: 0.3, bumpMap: dents, bumpScale: 1.4, envMapIntensity: 1.25, side: THREE.DoubleSide }));
  bowl.castShadow = bowl.receiveShadow = true;
  return bowl;
}

/** Hot oil and spice at the bottom of the cooking pan. */
export function makeOil(): THREE.Mesh {
  const oil = new THREE.Mesh(new THREE.CircleGeometry(0.86, 64), new THREE.MeshStandardMaterial({ color: 0x9c4407, roughness: 0.42, envMapIntensity: 0.3 }));
  oil.rotation.x = -Math.PI / 2;
  oil.position.y = 0.26;
  oil.receiveShadow = true;
  return oil;
}

/** An open takeaway box, 2 units wide, with a printed lid. */
export function makeBox(): THREE.Group {
  const box = new THREE.Group();
  const kraft = new THREE.MeshStandardMaterial({ color: 0xd9a066, roughness: 0.85, envMapIntensity: 0.4 });
  const print = canvasTexture(1024, 1024, (c) => {
    c.fillStyle = "#e2300f";
    c.fillRect(0, 0, 1024, 1024);
    c.strokeStyle = "#ffd75e";
    c.lineWidth = 14;
    c.strokeRect(56, 56, 912, 912);
    c.fillStyle = "#ffd75e";
    c.textAlign = "center";
    c.font = `800 210px ${getComputedStyle(document.body).fontFamily}`;
    c.fillText("Twiggy", 512, 500);
    c.fillText("Genie", 512, 700);
  });
  const slab = (w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material | THREE.Material[] = kraft) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  const front = canvasTexture(1024, 256, (c) => {
    c.fillStyle = "#d9a066";
    c.fillRect(0, 0, 1024, 256);
    c.fillStyle = "#e2300f";
    for (let k = 0; k < 16; k += 1) c.fillRect(k * 64, (k % 2) * 40 + 88, 64, 40);
  });
  const banded = new THREE.MeshStandardMaterial({ map: front, roughness: 0.85, envMapIntensity: 0.4 });
  box.add(slab(2.1, 0.05, 2.1, 0, 0.02, 0), slab(2.1, 0.5, 0.05, 0, 0.27, 1.03, banded), slab(2.1, 0.5, 0.05, 0, 0.27, -1.03, banded), slab(0.05, 0.5, 2.1, -1.03, 0.27, 0, banded), slab(0.05, 0.5, 2.1, 1.03, 0.27, 0, banded));
  const lid = new THREE.Group();
  lid.position.set(0, 0.52, -1.05);
  const printed = new THREE.MeshStandardMaterial({ map: print, roughness: 0.6, envMapIntensity: 0.5 });
  const panel = slab(2.1, 0.04, 2.1, 0, 0, 1.05, [kraft, kraft, kraft, printed, kraft, kraft]);
  lid.add(panel);
  lid.name = "lid";
  box.add(lid);
  return box;
}

/** Soft dark spot, used under food and under the plate. */
export function makeShade(strength: number): THREE.Mesh {
  const texture = canvasTexture(256, 256, (c) => {
    const glow = c.createRadialGradient(128, 128, 20, 128, 128, 128);
    glow.addColorStop(0, `rgba(30, 12, 0, ${strength})`);
    glow.addColorStop(0.55, `rgba(30, 12, 0, ${strength * 0.5})`);
    glow.addColorStop(1, "rgba(30, 12, 0, 0)");
    c.fillStyle = glow;
    c.fillRect(0, 0, 256, 256);
  });
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  shade.rotation.x = -Math.PI / 2;
  return shade;
}

export function steamTexture(): THREE.Texture {
  return canvasTexture(128, 128, (c) => {
    const glow = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, "rgba(255,255,255,.5)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = glow;
    c.fillRect(0, 0, 128, 128);
  });
}
