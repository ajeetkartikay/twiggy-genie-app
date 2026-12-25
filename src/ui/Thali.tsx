"use client";
/**
 * The cart, as a steel thali. Each dish is a bowl that drops in when it is added.
 * Everything is drawn from code, so there are no models or textures to download.
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { lookOf, type Look } from "./dish-look";

export interface ThaliDish { key: string; name: string; quantity: number }
/** open: being filled. covered: ordered and cooking. away: riding to the user. */
export type ThaliMode = "open" | "covered" | "away";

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
const lidShape = lathe([[3.02, 0], [3.0, 0.1], [2.82, 0.75], [2.3, 1.4], [1.45, 1.86], [0.5, 2.06], [0.12, 2.09], [0.1, 2.2], [0.26, 2.3], [0.28, 2.42], [0.16, 2.52], [0, 2.54]], 128);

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

interface Bit { position: [number, number, number]; rotation?: [number, number, number]; scale?: [number, number, number] }

/** Many copies of one shape in a single draw call. Used for rice, noodles, chunks and herbs. */
function Bits({ geometry, color, items, roughness = 0.7 }: { geometry: THREE.BufferGeometry; color: string; items: Bit[]; roughness?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    items.forEach((bit, i) => {
      dummy.position.set(...bit.position);
      dummy.rotation.set(...(bit.rotation ?? [0, 0, 0]));
      dummy.scale.set(...(bit.scale ?? [1, 1, 1]));
      dummy.updateMatrix();
      mesh.current!.setMatrixAt(i, dummy.matrix);
      mesh.current!.setColorAt(i, tint.set(color).offsetHSL(0, 0, ((i * 37) % 10) / 130 - 0.035));
    });
    mesh.current!.instanceMatrix.needsUpdate = true;
    if (mesh.current!.instanceColor) mesh.current!.instanceColor.needsUpdate = true;
  }, [items, color]);
  return (
    <instancedMesh ref={mesh} args={[geometry, undefined, items.length]} castShadow receiveShadow>
      <meshStandardMaterial roughness={roughness} />
    </instancedMesh>
  );
}

const shapes = {
  grain: new THREE.CapsuleGeometry(0.018, 0.1, 3, 6),
  leaf: new THREE.SphereGeometry(0.05, 8, 6),
  cube: new THREE.BoxGeometry(0.2, 0.17, 0.2),
  slab: new THREE.BoxGeometry(0.42, 0.24, 0.34),
  ball: new THREE.SphereGeometry(0.23, 24, 18),
  chunk: new THREE.IcosahedronGeometry(0.17, 1),
  bun: new THREE.SphereGeometry(0.36, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2),
  strand: new THREE.TorusGeometry(0.3, 0.022, 6, 28),
};

/** Points spread over the dish surface, higher in the middle like a real serving. */
function scatter(random: () => number, count: number, radius: number, height: number, mound: number): Bit[] {
  return Array.from({ length: count }, () => {
    const r = Math.sqrt(random()) * radius;
    const angle = random() * Math.PI * 2;
    return {
      position: [Math.cos(angle) * r, height + mound * (1 - (r / radius) ** 2) + random() * 0.02, Math.sin(angle) * r],
      rotation: [random() * 3, random() * 6, random() * 3],
    };
  });
}

function Food({ name, look }: { name: string; look: Look }) {
  const parts = useMemo(() => {
    const random = seeded(name);
    const ring = (count: number, radius: number, y: number): Bit[] =>
      Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2 + random();
        return { position: [Math.cos(angle) * radius, y, Math.sin(angle) * radius], rotation: [random() * 0.5, random() * 6, random() * 0.5] };
      });
    const mounded = look.shape === "rice" || look.shape === "noodles" || look.shape === "salad";
    return {
      mounded,
      grains: look.shape === "rice" ? scatter(random, 260, 0.74, 0.45, 0.27) : [],
      strands: look.shape === "noodles"
        ? Array.from({ length: 46 }, (): Bit => ({
            position: [(random() - 0.5) * 0.7, 0.46 + random() * 0.24, (random() - 0.5) * 0.7],
            rotation: [Math.PI / 2 + (random() - 0.5) * 0.9, (random() - 0.5) * 0.9, 0], scale: [0.6 + random() * 0.5, 0.6 + random() * 0.4, 1],
          }))
        : [],
      cubes: look.shape === "curry" ? ring(6, 0.42, 0.47).concat(ring(1, 0.04, 0.5)) : [],
      chunks: look.shape === "chunks" ? ring(7, 0.5, 0.5).concat(ring(4, 0.22, 0.64)) : look.shape === "salad" ? scatter(random, 46, 0.7, 0.46, 0.2).map((b) => ({ ...b, scale: [0.6, 0.45, 0.6] as [number, number, number] })) : [],
      balls: look.shape === "balls" ? ring(4, 0.42, 0.5).map((b) => ({ ...b, rotation: [0, 0, 0] as [number, number, number], scale: [1, 0.78, 1] as [number, number, number] })) : [],
      slabs: look.shape === "blocks" ? ring(4, 0.36, 0.5).concat(ring(1, 0.02, 0.7)) : [],
      buns: look.shape === "bread" ? ([[-0.3, 0.44, 0.12], [0.32, 0.44, -0.12]] as [number, number, number][]).map((position): Bit => ({ position })) : [],
      herbs: scatter(random, look.shape === "dosa" ? 0 : 16, 0.55, mounded ? 0.5 : 0.52, mounded ? 0.26 : 0.03).map((b) => ({ ...b, scale: [1, 0.25, 0.6] as [number, number, number] })),
    };
  }, [name, look.shape]);

  if (look.shape === "dosa") {
    return (
      <group position={[0, 0.74, 0]} rotation={[0, 0.5, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.2, 0.25, 2.3, 32, 1, true]} />
          <meshStandardMaterial color={look.base} roughness={0.55} bumpMap={lines} bumpScale={1.5} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, -0.3, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.84, 48]} />
          <meshStandardMaterial color="#f4efe2" roughness={0.4} />
        </mesh>
        <mesh position={[0, -0.28, 0.5]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.26, 32]} />
          <meshStandardMaterial color={look.garnish} roughness={0.3} />
        </mesh>
      </group>
    );
  }
  return (
    <group>
      {parts.mounded ? (
        <mesh position={[0, 0.36, 0]} scale={[1, 0.42, 1]} receiveShadow>
          <sphereGeometry args={[0.83, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={look.base} roughness={0.85} />
        </mesh>
      ) : (
        <mesh position={[0, 0.44, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[0.86, 56]} />
          <meshPhysicalMaterial color={look.base} roughness={0.32} clearcoat={0.7} clearcoatRoughness={0.25} />
        </mesh>
      )}
      {parts.grains.length > 0 && <Bits geometry={shapes.grain} color={look.bits} items={parts.grains} />}
      {parts.strands.length > 0 && <Bits geometry={shapes.strand} color={look.bits} items={parts.strands} roughness={0.45} />}
      {parts.cubes.length > 0 && <Bits geometry={shapes.cube} color={look.bits} items={parts.cubes} roughness={0.5} />}
      {parts.chunks.length > 0 && <Bits geometry={shapes.chunk} color={look.bits} items={parts.chunks} roughness={0.45} />}
      {parts.balls.length > 0 && <Bits geometry={shapes.ball} color={look.bits} items={parts.balls} roughness={0.35} />}
      {parts.slabs.length > 0 && <Bits geometry={shapes.slab} color={look.bits} items={parts.slabs} roughness={0.6} />}
      {parts.buns.length > 0 && <Bits geometry={shapes.bun} color={look.bits} items={parts.buns} roughness={0.5} />}
      <Bits geometry={shapes.leaf} color={look.garnish} items={parts.herbs} />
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
  if (count === 1) return { x: 0, z: 0, scale: 1.75 };
  const radius = count === 2 ? 1.28 : count <= 4 ? 1.55 : 1.85;
  const angle = (index / count) * Math.PI * 2 + (count === 2 ? 0.3 : Math.PI / 4);
  return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, scale: count === 2 ? 1.25 : count <= 4 ? 1.08 : 0.84 };
}

function Bowl({ dish, index, count, still }: { dish: ThaliDish; index: number; count: number; still: boolean }) {
  const group = useRef<THREE.Group>(null);
  const motion = useRef({ y: still ? 0.02 : 6 + index * 0.6, speed: 0, bump: 0 });
  const look = lookOf(dish.name);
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
    if (m.bump > 0 && m.y <= 0.021) { m.speed = 3; m.bump = 0; }
    const ease = 1 - Math.exp(-9 * time);
    g.position.x += (target.x - g.position.x) * ease;
    g.position.z += (target.z - g.position.z) * ease;
    g.position.y = m.y;
    g.scale.setScalar(g.scale.x + (target.scale - g.scale.x) * ease);
  });

  return (
    <group ref={group} position={[target.x, 6, target.z]} scale={target.scale}>
      <mesh geometry={bowlShape} material={steel} castShadow receiveShadow />
      <Food name={dish.name} look={look} />
      {look.hot && !still && <Steam />}
    </group>
  );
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
  const marks = useMemo(() => Array.from({ length: 9 }, (_, i): Bit => ({ position: [(i - 4) * 5, 0, 0] })), []);
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const place = new THREE.Matrix4();
    marks.forEach((mark, i) => mesh.current!.setMatrixAt(i, place.makeTranslation(...mark.position)));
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

function Scene({ dishes, mode, still }: { dishes: ThaliDish[]; mode: ThaliMode; still: boolean }) {
  const root = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const lid = useRef<THREE.Mesh>(null);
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
    if (!still) spin.current!.rotation.y = clock.elapsedTime * 0.07;
    const l = lid.current!;
    const goalY = mode === "open" ? 15 : 0.3;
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
          {dishes.slice(0, MAX_BOWLS).map((dish, i, all) => <Bowl key={dish.key} dish={dish} index={i} count={all.length} still={still} />)}
          <mesh ref={lid} geometry={lidShape} material={steel} position={[0, 15, 0]} castShadow />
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

export default function Thali({ dishes, mode }: { dishes: ThaliDish[]; mode: ThaliMode }) {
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
      <Scene dishes={dishes} mode={mode} still={still} />
    </Canvas>
  );
}
