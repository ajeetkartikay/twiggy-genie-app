"use client";
/**
 * The cart, as a steel thali. Each dish is cooked from the recipe in food/dishes.ts.
 * Everything is drawn from code, so there are no models or textures to download.
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { dishFor, type Dish, type Layer, type Vessel } from "./food/dishes";
import { MODELS } from "./food/models";

export interface ThaliDish { key: string; name: string; quantity: number }
/** open: being filled. cooking: the food tosses in its bowl. away: riding to the user under a glass lid. */
export type ThaliMode = "open" | "cooking" | "away";

const MAX_BOWLS = 8;
const FLOOR = -0.42;

/** A small random generator with a seed, so a dish looks the same every time it is drawn. */
function seeded(text: string) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const lathe = (points: [number, number][], segments = 96) =>
  new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments);

const plateShape = lathe([[0, 0.03], [0.5, 0.03], [0.56, 0], [2.3, 0], [2.36, 0.03], [2.42, 0], [2.7, 0], [2.86, 0.05], [2.98, 0.26], [3.1, 0.34], [3.16, 0.33], [3.14, 0.27], [3.0, 0.12], [2.9, -0.04], [0, -0.05]], 160);
const bowlShape = lathe([[0, 0.02], [0.56, 0.02], [0.72, 0.12], [0.84, 0.36], [0.88, 0.56], [0.93, 0.585], [0.94, 0.56], [0.9, 0.33], [0.78, 0.07], [0.6, -0.02], [0, -0.02]]);
const potShape = lathe([[0, 0.03], [0.5, 0.03], [0.78, 0.13], [0.95, 0.33], [0.97, 0.5], [0.9, 0.66], [0.9, 0.7], [1.03, 0.76], [1.03, 0.72], [0.95, 0.66], [1.01, 0.5], [0.99, 0.3], [0.8, 0.07], [0.5, -0.02], [0, -0.02]]);
const dishShape = lathe([[0, 0.06], [0.85, 0.06], [1.0, 0.09], [1.2, 0.2], [1.23, 0.2], [1.22, 0.17], [1.02, 0.03], [0.8, -0.02], [0, -0.02]]);
const leafShape = (() => {
  const outline = new THREE.Shape();
  outline.moveTo(-1.3, 0);
  outline.bezierCurveTo(-1.2, 0.98, 0.95, 1.12, 1.36, 0.08);
  outline.bezierCurveTo(1.2, -1.02, -1.05, -1.04, -1.3, 0);
  return new THREE.ExtrudeGeometry(outline, { depth: 0.012, bevelEnabled: false, curveSegments: 40 }).rotateX(-Math.PI / 2);
})();
const lidShape = lathe([[3.02, 0], [3.0, 0.1], [2.82, 0.75], [2.3, 1.4], [1.45, 1.86], [0.5, 2.06], [0.12, 2.09], [0, 2.1]], 128);
const lidRim = lathe([[3.0, 0], [3.06, 0], [3.06, 0.1], [2.99, 0.1]], 128);
const lidKnob = new THREE.SphereGeometry(0.2, 24, 18);

/** Fine concentric lines, like steel that was spun on a lathe. */
function brushedLines() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 1024;
  const g = canvas.getContext("2d")!;
  const random = seeded("brushed steel");
  for (let y = 0; y < canvas.height; y++) {
    const shade = 120 + random() * 110;
    g.fillStyle = `rgb(${shade},${shade},${shade})`;
    g.fillRect(0, y, 4, 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}
const lines = brushedLines();

const steel = new THREE.MeshStandardMaterial({ color: "#e8eaec", metalness: 1, roughness: 0.2, side: THREE.DoubleSide });
const plateSteel = new THREE.MeshStandardMaterial({ color: "#cfd4d8", metalness: 1, roughness: 0.42, roughnessMap: lines, bumpMap: lines, bumpScale: 0.35, side: THREE.DoubleSide });

const copper = new THREE.MeshStandardMaterial({ color: "#c8794a", metalness: 1, roughness: 0.3, side: THREE.DoubleSide });
const ceramic = new THREE.MeshPhysicalMaterial({ color: "#f4efe6", roughness: 0.35, clearcoat: 0.6, side: THREE.DoubleSide });
const banana = new THREE.MeshStandardMaterial({ color: "#3f8a35", roughness: 0.5, bumpMap: lines, bumpScale: 0.6 });
const glass = new THREE.MeshPhysicalMaterial({ color: "#ffffff", transparent: true, opacity: 0.16, roughness: 0.03, metalness: 0, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });

/** top: height of the food. radius: how wide it may spread. */
const VESSELS: Record<Vessel, { shape: THREE.BufferGeometry; material: THREE.Material; top: number; radius: number }> = {
  bowl: { shape: bowlShape, material: steel, top: 0.44, radius: 0.82 },
  pot: { shape: potShape, material: copper, top: 0.56, radius: 0.9 },
  plate: { shape: dishShape, material: ceramic, top: 0.07, radius: 0.9 },
  leaf: { shape: leafShape, material: banana, top: 0.03, radius: 0.95 },
};

/** Gives the steel something to reflect, without loading an image. */
function Reflections() {
  const { gl, scene } = useThree();
  useLayoutEffect(() => {
    const generator = new THREE.PMREMGenerator(gl);
    const texture = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = texture;
    scene.environmentIntensity = 0.6;
    return () => { scene.environment = null; texture.dispose(); generator.dispose(); };
  }, [gl, scene]);
  return null;
}

interface Bit { position: [number, number, number]; tilt: [number, number]; turn: number; size: number }

const foodPaint = (shine: number) => new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 - shine, clearcoat: shine > 0.5 ? 0.8 : 0, clearcoatRoughness: 0.2 });
const paints = new Map<number, THREE.Material>();
const paintFor = (shine: number) => paints.get(shine) ?? paints.set(shine, foodPaint(shine)).get(shine)!;

/** Where every piece of one layer lands. */
function arrange(layer: Layer, dish: Dish, random: () => number): Bit[] {
  const { top, radius } = VESSELS[dish.vessel];
  const mound = dish.mound?.[1] ?? 0;
  // The same dome as the mound drawn below, so pieces rest on it.
  const heightAt = (r: number) => top + (mound && (mound + 0.04) * Math.sqrt(1 - Math.min(1, r / radius) ** 2) - 0.03) + (layer.y ?? 0);
  const start = random() * Math.PI * 2;
  return Array.from({ length: layer.count }, (_, i): Bit => {
    if (layer.place === "at") {
      const [x, y, z] = layer.at![i];
      return { position: [x, y + heightAt(Math.hypot(x, z)), z], tilt: layer.tilt ?? [0, 0], turn: layer.turn ?? random() * 6, size: layer.size ?? 1 };
    }
    const piled = layer.place === "pile";
    const r = piled ? Math.sqrt(random()) * (layer.r ?? radius * 0.94) : layer.r!;
    const angle = piled ? random() * Math.PI * 2 : start + (i / layer.count) * Math.PI * 2;
    const loose = piled && !layer.tilt;
    return {
      position: [Math.cos(angle) * r, heightAt(r) + (piled ? random() * 0.03 : 0), Math.sin(angle) * r],
      tilt: loose ? [(random() - 0.5) * 0.9, (random() - 0.5) * 0.9] : layer.tilt ?? [0, 0],
      turn: layer.turn ?? (piled ? random() * 6 : -angle + 0.4),
      size: (layer.size ?? 1) * (piled ? 0.85 + random() * 0.3 : 1),
    };
  });
}

/** Falls, lands and gives one small bounce. `t` runs from 0 to 1. */
const fall = (t: number) => (t < 0.7 ? 1 - (t / 0.7) ** 2 : 0.09 * Math.sin(((t - 0.7) / 0.3) * Math.PI));

const FALL_SECONDS = 0.62;
const LAYER_SECONDS = 0.55;

/** One ingredient, many times, in a single draw call. The pieces rain in, and hop while the kitchen cooks. */
function Ingredient({ layer, bits, delay, cooking, still }: { layer: Layer; bits: Bit[]; delay: number; cooking: boolean; still: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const clock = useRef({ age: 0, heat: 0, settled: false });
  const dummy = useMemo(() => { const d = new THREE.Object3D(); d.rotation.order = "YXZ"; return d; }, []);

  const lay = (age: number, heat: number, time: number) => {
    bits.forEach((bit, i) => {
      const t = still ? 1 : THREE.MathUtils.clamp((age - delay - (i / bits.length) * LAYER_SECONDS) / FALL_SECONDS, 0, 1);
      const wave = Math.sin(time * 5 + bit.position[0] * 4 + bit.position[2] * 3);
      const hop = heat * Math.max(0, wave) ** 3 * 0.13;
      dummy.position.set(bit.position[0], bit.position[1] + (t < 1 ? fall(t) * 2.2 : 0) + hop, bit.position[2]);
      dummy.rotation.set(bit.tilt[0] + hop * 1.4, bit.turn + (1 - t) * 2, bit.tilt[1]);
      dummy.scale.setScalar(t === 0 ? 0 : bit.size * Math.min(1, 0.4 + t));
      dummy.updateMatrix();
      mesh.current!.setMatrixAt(i, dummy.matrix);
    });
    mesh.current!.instanceMatrix.needsUpdate = true;
  };

  useLayoutEffect(() => {
    const tint = new THREE.Color();
    bits.forEach((_, i) => mesh.current!.setColorAt(i, tint.set(layer.tint ?? "#ffffff").offsetHSL(0, 0, ((i * 37) % 10) / 160 - 0.028)));
    mesh.current!.instanceColor!.needsUpdate = true;
    clock.current = { age: 0, heat: 0, settled: false };
    lay(0, 0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bits, still]);

  useFrame(({ clock: { elapsedTime } }, delta) => {
    const c = clock.current;
    c.age += Math.min(delta, 0.1);
    c.heat += ((cooking && !still ? 1 : 0) - c.heat) * 0.04;
    const landed = c.age > delay + LAYER_SECONDS + FALL_SECONDS;
    if (landed && c.heat < 0.01 && c.settled) return; // nothing moves, so nothing is computed
    lay(c.age, c.heat, elapsedTime);
    c.settled = landed && c.heat < 0.01;
  });

  return <instancedMesh ref={mesh} args={[MODELS[layer.model], paintFor(layer.shine ?? 0.35), bits.length]} frustumCulled={false} castShadow receiveShadow />;
}

function Food({ name, dish, cooking, still }: { name: string; dish: Dish; cooking: boolean; still: boolean }) {
  const layers = useMemo(() => {
    const random = seeded(name);
    return dish.layers.map((layer) => ({ layer, bits: arrange(layer, dish, random) }));
  }, [name, dish]);
  const { top, radius } = VESSELS[dish.vessel];
  return (
    <group>
      {dish.mound && (
        <mesh position={[0, top - 0.05, 0]} scale={[1, (dish.mound[1] + 0.04) / radius, 1]} receiveShadow>
          <sphereGeometry args={[radius, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={dish.mound[0]} roughness={0.85} />
        </mesh>
      )}
      {dish.liquid && (
        <mesh position={[0, top, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[radius + 0.04, 56]} />
          <meshPhysicalMaterial color={dish.liquid} roughness={0.32} clearcoat={0.7} clearcoatRoughness={0.25} />
        </mesh>
      )}
      {layers.map(({ layer, bits }, i) => <Ingredient key={i} layer={layer} bits={bits} delay={0.55 + i * 0.24} cooking={cooking} still={still} />)}
    </group>
  );
}

const steamTexture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!;
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, "rgba(255,255,255,.55)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
};

function Steam() {
  const group = useRef<THREE.Group>(null);
  const texture = useMemo(steamTexture, []);
  useEffect(() => () => texture.dispose(), [texture]);
  useFrame(({ clock }) => {
    group.current!.children.forEach((sprite, i) => {
      const t = (clock.elapsedTime * 0.22 + i / 4) % 1;
      sprite.position.set(Math.sin(t * 5 + i * 2) * 0.16, 0.7 + t * 1.5, Math.cos(i * 3) * 0.12);
      sprite.scale.setScalar(0.5 + t * 0.9);
      (sprite as THREE.Sprite).material.opacity = Math.sin(t * Math.PI) * 0.34;
    });
  });
  return (
    <group ref={group}>
      {[0, 1, 2, 3].map((i) => <sprite key={i}><spriteMaterial map={texture} transparent depthWrite={false} opacity={0} /></sprite>)}
    </group>
  );
}

/** Where bowl `index` of `count` stands: alone in the middle, or evenly around the plate. */
function seat(index: number, count: number): { x: number; z: number; scale: number } {
  if (count === 1) return { x: 0, z: 0.3, scale: 2.1 };
  const radius = count === 2 ? 1.28 : count <= 4 ? 1.55 : 1.85;
  const angle = (index / count) * Math.PI * 2 + (count === 2 ? 0.3 : Math.PI / 4);
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, scale: count === 2 ? 1.25 : count <= 4 ? 1.08 : 0.84 };
}

/**
 * One dish. In a cart it drops onto the plate. On the homepage it glides in from the right
 * while the one before it glides out to the left.
 */
function Bowl({ dish, index, count, leaving, showcase, cooking, still }: {
  dish: ThaliDish; index: number; count: number; leaving: boolean; showcase: boolean; cooking: boolean; still: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const motion = useRef({ y: still || showcase ? 0.02 : 6 + index * 0.6, speed: 0, bump: 0, here: still || !showcase ? 1 : 0, size: 0 });
  const recipe = dishFor(dish.name);
  const vessel = VESSELS[recipe.vessel];
  const target = seat(index, count);

  useEffect(() => { motion.current.bump = still ? 0 : 1; }, [dish.quantity, still]); // a hop when the quantity changes

  useFrame((_, delta) => {
    const g = group.current!;
    const m = motion.current;
    // Small fixed steps keep the bounce the same on a slow laptop and on a fast screen.
    const time = Math.min(delta, 0.25);
    const steps = Math.ceil(time / (1 / 90));
    const dt = time / steps;
    for (let i = 0; i < steps; i++) {
      m.speed -= 30 * dt; // gravity
      m.y += m.speed * dt;
      if (m.y < 0.02) { m.y = 0.02; m.speed = Math.abs(m.speed) > 1 ? -m.speed * 0.34 : 0; } // bounce
    }
    if (m.bump > 0 && m.y <= 0.021) { if (!showcase) m.speed = 3; m.bump = 0; }

    // here: 0 is off the plate, 1 is on it.
    m.here = THREE.MathUtils.clamp(m.here + (leaving ? -1 : 1) * (still ? 1 : Math.min(delta, 0.05) / 0.8), 0, 1);
    const shown = THREE.MathUtils.smootherstep(m.here, 0, 1);
    const side = showcase ? (1 - shown) * (leaving ? -2.6 : 2.6) : 0;
    const ease = 1 - Math.exp(-9 * time);
    m.size = m.size === 0 ? target.scale : m.size + (target.scale - m.size) * ease;
    g.position.x = side !== 0 ? target.x + side : g.position.x + (target.x - g.position.x) * ease;
    g.position.z += (target.z - g.position.z) * ease;
    g.position.y = m.y + (1 - shown) * (leaving && !showcase ? 2 : 0.9);
    g.rotation.y = (1 - shown) * (leaving ? 1.6 : -1.6);
    g.scale.setScalar(Math.max(0.0001, m.size * shown));
  });

  return (
    <group ref={group} position={[target.x, 6, target.z]} scale={0.0001}>
      <mesh geometry={vessel.shape} material={vessel.material} castShadow receiveShadow />
      <Food name={dish.name} dish={recipe} cooking={cooking && !leaving} still={still} />
      {recipe.hot && !still && <Steam />}
    </group>
  );
}

/** The dishes to draw, including the ones that are still on their way out. */
function useStage(dishes: ThaliDish[]) {
  const [before, setBefore] = useState(dishes);
  const [gone, setGone] = useState<{ dish: ThaliDish; index: number; count: number }[]>([]);
  if (before !== dishes) {
    setBefore(dishes);
    const left = before.map((dish, index) => ({ dish, index, count: before.length })).filter(({ dish }) => !dishes.some((d) => d.key === dish.key));
    setGone([...gone.filter((g) => !dishes.some((d) => d.key === g.dish.key)), ...left]);
  }
  useEffect(() => {
    if (gone.length === 0) return;
    const timer = setTimeout(() => setGone([]), 1500);
    return () => clearTimeout(timer);
  }, [gone]);
  return [
    ...dishes.map((dish, index) => ({ dish, index, count: dishes.length, leaving: false })),
    ...gone.map((g) => ({ ...g, leaving: true })),
  ];
}

/** Road markings that slide past under the plate while the order is on its way. */
function Road({ moving }: { moving: boolean }) {
  const group = useRef<THREE.Group>(null);
  const edges = useRef<THREE.Group>(null);
  const paint = useRef<THREE.MeshBasicMaterial>(null);
  useFrame((_, delta) => {
    const time = Math.min(delta, 0.25);
    paint.current!.opacity += ((moving ? 0.8 : 0) - paint.current!.opacity) * (1 - Math.exp(-3 * time));
    group.current!.visible = edges.current!.visible = paint.current!.opacity > 0.01;
    group.current!.position.x = (group.current!.position.x - time * 9) % 5;
  });
  const stripe = useMemo(() => new THREE.PlaneGeometry(2.6, 0.34), []);
  const material = <meshBasicMaterial ref={paint} color="#fff3d6" transparent opacity={0} />;
  const marks = useMemo(() => Array.from({ length: 9 }, (_, i) => (i - 4) * 5), []);
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const place = new THREE.Matrix4();
    marks.forEach((x, i) => mesh.current!.setMatrixAt(i, place.makeTranslation(x, 0, 0)));
    mesh.current!.instanceMatrix.needsUpdate = true;
  }, [marks]);
  return (
    <group rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR - 0.01, 0]}>
      <group ref={group}><instancedMesh ref={mesh} args={[stripe, undefined, marks.length]}>{material}</instancedMesh></group>
      <group ref={edges}>
        {[-4.2, 4.2].map((y) => (
          <mesh key={y} position={[0, y, 0]}><planeGeometry args={[60, 0.12]} /><meshBasicMaterial color="#fff3d6" transparent opacity={0.45} /></mesh>
        ))}
      </group>
    </group>
  );
}

function Scene({ dishes, mode, showcase, still }: { dishes: ThaliDish[]; mode: ThaliMode; showcase: boolean; still: boolean }) {
  const root = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const lid = useRef<THREE.Group>(null);
  const stage = useStage(useMemo(() => dishes.slice(0, MAX_BOWLS), [dishes]));
  const { camera, size } = useThree();

  useLayoutEffect(() => {
    // Keep the whole plate in view on a tall phone and on a wide screen.
    const distance = Math.max(9.6, 10.8 / (size.width / size.height));
    camera.position.set(0, distance * 0.76, distance * 0.66);
    camera.lookAt(0, -0.1, 0);
  }, [camera, size]);

  useFrame(({ pointer, clock }, delta) => {
    const ease = 1 - Math.exp(-3.2 * Math.min(delta, 0.25));
    const g = root.current!;
    // On the road the covered plate shakes a little, like a delivery box on a scooter.
    const shake = mode === "away" && !still ? 1 : 0;
    g.position.y = shake * (Math.abs(Math.sin(clock.elapsedTime * 7)) * 0.07 + Math.sin(clock.elapsedTime * 2.3) * 0.04);
    // Step back while it travels, so the road shows around the plate.
    g.scale.setScalar(g.scale.x + ((mode === "away" ? 0.62 : 1) - g.scale.x) * ease * (still ? 20 : 0.6));
    g.rotation.x += ((still ? 0 : -pointer.y * 0.1) - g.rotation.x) * ease;
    g.rotation.z += ((still ? 0 : -pointer.x * 0.08) - g.rotation.z) * ease;
    if (!still) spin.current!.rotation.y = Math.sin(clock.elapsedTime * 0.35) * 0.35;
    const l = lid.current!;
    const goalY = mode === "away" ? 0.3 : 15;
    l.position.y += (goalY - l.position.y) * ease * (still ? 20 : 1.3);
    l.visible = l.position.y < 12;
  });

  return (
    <>
      <Reflections />
      <ambientLight intensity={0.15} />
      <directionalLight
        position={[-4, 9, 3]} intensity={1.9} castShadow shadow-mapSize={[1024, 1024]} shadow-radius={6} shadow-bias={-0.0006}
        shadow-camera-left={-6} shadow-camera-right={6} shadow-camera-top={6} shadow-camera-bottom={-6}
      />
      <group ref={root}>
        <group ref={spin}>
          <mesh geometry={plateShape} material={plateSteel} castShadow receiveShadow />
          {stage.map(({ dish, ...place }) => <Bowl key={dish.key} dish={dish} {...place} showcase={showcase} cooking={mode === "cooking"} still={still} />)}
          <group ref={lid} position={[0, 15, 0]}>
            <mesh geometry={lidShape} material={glass} />
            <mesh geometry={lidRim} material={steel} />
            <mesh geometry={lidKnob} material={steel} position={[0, 2.2, 0]} />
          </group>
        </group>
      </group>
      <Road moving={mode === "away" && !still} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR, 0]} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <shadowMaterial opacity={0.26} />
      </mesh>
    </>
  );
}

export default function Thali({ dishes, mode, showcase = false }: { dishes: ThaliDish[]; mode: ThaliMode; showcase?: boolean }) {
  const [still, setStill] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setStill(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return (
    <Canvas shadows="percentage" dpr={[1, 1.75]} camera={{ fov: 38 }} gl={{ antialias: true, alpha: true, toneMapping: THREE.NeutralToneMapping }} aria-hidden>
      <Scene dishes={dishes} mode={mode} showcase={showcase} still={still} />
    </Canvas>
  );
}
