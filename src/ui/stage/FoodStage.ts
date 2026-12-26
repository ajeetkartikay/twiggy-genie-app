/**
 * The 3D stage. Food falls from above onto a plate, and flies off upwards when the next dish comes.
 * After an order the same dish is cooked in a copper kadhai, travels in a box, and lands on the plate.
 *
 * The canvas covers the whole screen behind the page. A page element, the "slot", says where the plate goes.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { makeBowl, makeBox, makeOil, makePlate, makeShade, steamTexture } from "./crockery";
import { BITS, fileFor, lookFor, type BitName } from "./looks";
import { fall, fallTime, faller, hop, leave, Spring, type Faller } from "./motion";
import { buildBit, buildDish, loadColour, type Piece } from "./relief";

/** plate: served. pan: being cooked. box: on its way. */
export type Vessel = "plate" | "pan" | "box";
export interface StageDish { key: string; name: string; hot: boolean }
export interface Scene { vessel: Vessel; dishes: StageDish[]; /** Ingredients that keep dropping in, before cooking starts. */ raining?: BitName[]; /** The food has the whole width, with no conversation beside it. */ wide: boolean }

interface Serving { name: string; root: THREE.Group; food: Faller[]; around: Faller[]; steam: THREE.Sprite[]; born: number; leftAt: number }
interface Seat {
  key: string; vessel: Vessel; root: THREE.Group; prop: Faller; born: number; leftAt: number; serving: Serving | null; leaving: Serving[];
  x: Spring; z: Spring; y: Spring; tiltX: Spring; tiltZ: Spring; rain: { faller: Faller; start: number }[];
}

const CAMERA_DISTANCE = 9;
const ELEVATION = 0.86; // radians above the table
const MAX_SEATS = 8;
const FOOD = { plate: { scale: 0.8, y: 0.055 }, bowl: { scale: 0.66, y: 0.36 }, pan: { scale: 1, y: 0.44 }, box: { scale: 0.92, y: 0.14 } };
const spread = (count: number) => (count === 1 ? 0 : 1.1 / Math.sin(Math.PI / Math.max(count, 2)));

export class FoodStage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.5, 60);
  private seats: Seat[] = [];
  private gone: Seat[] = [];
  private dishes = new Map<string, Promise<Piece[]>>();
  private bits = new Map<BitName, Promise<THREE.Mesh>>();
  private plate = makePlate();
  private bowl = makeBowl();
  private oil = makeOil();
  private box: THREE.Group | null = null;
  private steam = steamTexture();
  private shade = makeShade(0.5);
  private sun: THREE.DirectionalLight;
  private time = 0;
  private last = 0;
  private frame = 0;
  private slow = 0;
  private quality: number;
  private zoom = 0;
  private reach = 1;
  private centre = { x: 0, y: 0 };
  private look = { x: 0, y: 0 };
  private pointer = { x: 0, y: 0 };
  private twist = 0;
  private twistSpeed = 0;
  private tossedAt = -10;
  private wanted = 0;
  private wide = true;
  private closed = false;

  constructor(private canvas: HTMLCanvasElement, private slot: () => DOMRect | null, private still: boolean) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.quality = Math.min(window.devicePixelRatio, 2);

    const room = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = room.fromScene(new RoomEnvironment(), 0.04).texture;
    room.dispose();
    this.sun = new THREE.DirectionalLight(0xfff1dc, 1.85);
    this.sun.position.set(-3.6, 7.5, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.radius = 5;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.045;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ color: 0x2a0d00, opacity: 0.3 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.055;
    floor.receiveShadow = true;
    this.scene.add(this.sun, floor);

    window.addEventListener("pointermove", this.onPointer, { passive: true });
    document.addEventListener("visibilitychange", this.onVisible);
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  // --- what is on stage --------------------------------------------------------

  /** Loads a dish early, so that it can fall the moment it is wanted. */
  prepare(name: string) { void this.pieces(name, 1); }

  async show({ vessel, dishes, raining, wide }: Scene) {
    this.wide = wide;
    const turn = (this.wanted += 1);
    const list = dishes.slice(0, vessel === "plate" ? MAX_SEATS : 1);
    const step = list.length > 2 ? 2 : 1;
    const loaded = await Promise.all(list.map(async (dish) => {
      const look = lookFor(dish.name);
      return { dish, look, pieces: raining ? [] : await this.pieces(dish.name, step), bits: await Promise.all((raining ?? look.bits).map((bit) => this.bit(bit))) };
    }));
    if (turn !== this.wanted || this.closed) return;

    // Plates that still hold a wanted dish stay. A plate whose dish is gone takes the next new dish.
    const free = this.seats.filter((seat) => !list.some((dish) => dish.key === seat.key) || seat.vessel !== vessel);
    const kept = this.seats.filter((seat) => !free.includes(seat));
    const next = loaded.map(({ dish, look, pieces, bits }, index) => {
      const old = kept.find((seat) => seat.key === dish.key);
      const reused = !old && free.find((seat) => seat.vessel === vessel);
      const seat = old ?? (reused || this.addSeat(vessel, index, list.length));
      if (reused) free.splice(free.indexOf(reused), 1);
      seat.key = dish.key;
      const wait = seat.born === this.time ? 0.34 : seat.serving && !this.still ? 0.14 : 0;
      if (seat.serving?.name !== dish.name || (pieces.length > 0) !== (seat.serving.food.length > 0)) {
        this.clear(seat);
        if (pieces.length) seat.serving = this.serve(seat, dish, look.vessel, pieces, raining ? [] : bits, wait, list.length);
      }
      this.rain(seat, raining ? bits : []);
      return seat;
    });
    for (const seat of free) { this.clear(seat); this.rain(seat, []); seat.leftAt = this.time + 0.05; this.gone.push(seat); }
    this.seats = next;

    const radius = spread(next.length);
    next.forEach((seat, index) => {
      const angle = (index / next.length) * Math.PI * 2 + (next.length === 2 ? 0.55 : next.length === 4 ? Math.PI / 4 : -Math.PI / 2);
      seat.x.target = Math.cos(angle) * radius;
      seat.z.target = Math.sin(angle) * radius;
      if (seat.born === this.time) { seat.x.value = seat.x.target; seat.z.value = seat.z.target; }
    });
    this.reach = (radius + (vessel === "plate" ? 1.08 : vessel === "pan" ? 1.42 : 2.1)) * (next.length > 2 ? 0.9 : 1);
    this.fitShadows();
  }

  /** Every piece jumps and lands again. */
  toss() { if (this.time - this.tossedAt > 1.3) this.tossedAt = this.time; }

  /** Turns the plate by hand. */
  spin(pixels: number) { this.twist += pixels * 0.008; this.twistSpeed = pixels * 0.25; }

  dispose() {
    this.closed = true;
    cancelAnimationFrame(this.frame);
    window.removeEventListener("pointermove", this.onPointer);
    document.removeEventListener("visibilitychange", this.onVisible);
    this.scene.traverse((thing) => {
      const mesh = thing as THREE.Mesh;
      mesh.geometry?.dispose();
      for (const material of [mesh.material ?? []].flat()) material.dispose();
    });
    this.renderer.dispose();
  }

  private pieces(name: string, step: number): Promise<Piece[]> {
    const id = `${fileFor(name)}:${step}`;
    const known = this.dishes.get(id);
    if (known) { this.dishes.delete(id); this.dishes.set(id, known); return known; }
    const file = `/food3d/${fileFor(name)}`;
    const making = (async () => {
      const shape = new Image();
      shape.src = `${file}-shape.png`;
      const [colour] = await Promise.all([loadColour(`${file}.webp`), shape.decode()]);
      if (!this.closed) this.renderer.initTexture(colour);
      return buildDish(colour, shape, lookFor(name).height, step);
    })();
    this.dishes.set(id, making);
    making.catch(() => this.dishes.delete(id));
    if (this.dishes.size > 12) void this.forget(this.dishes.keys().next().value!);
    return making;
  }

  private async forget(id: string) {
    const pieces = await this.dishes.get(id);
    this.dishes.delete(id);
    // Something still on stage keeps its own reference; three.js uploads it again if it has to.
    for (const { mesh } of pieces ?? []) mesh.geometry.dispose();
    const material = pieces?.[0]?.mesh.material as THREE.MeshStandardMaterial | undefined;
    material?.map?.dispose();
    material?.dispose();
  }

  private bit(name: BitName): Promise<THREE.Mesh> {
    const known = this.bits.get(name);
    if (known) return known;
    const making = loadColour(`/food3d/bits/${name}.webp`).then((colour) => buildBit(colour, BITS[name]));
    this.bits.set(name, making);
    return making;
  }

  private addSeat(vessel: Vessel, index: number, count: number): Seat {
    const root = new THREE.Group();
    const prop = vessel === "plate" ? this.plate.clone() : vessel === "pan" ? this.bowl.clone() : (this.box ??= makeBox()).clone();
    if (vessel === "pan") { prop.scale.setScalar(1.22); prop.add(this.oil.clone()); }
    if (vessel === "box") { prop.getObjectByName("lid")!.rotation.x = -1.95; prop.rotation.y = 0; }
    root.add(prop);
    this.scene.add(root);
    const spring = () => new Spring(0, 0, 70, 14);
    return {
      key: "", vessel, root, prop: faller(prop, new THREE.Vector3(), { delay: index * 0.09, turns: vessel === "plate" ? 0.5 : 0.12, scatter: new THREE.Vector2(0, count > 1 ? -0.4 : 0), weight: 0.4 }),
      born: this.time, leftAt: Infinity, serving: null, leaving: [], x: spring(), z: spring(), y: new Spring(), tiltX: new Spring(0, 0, 200, 13), tiltZ: new Spring(0, 0, 200, 13), rain: [],
    };
  }

  private clear(seat: Seat) {
    if (!seat.serving) return;
    seat.serving.leftAt = Math.max(this.time, seat.serving.born);
    // A bowl takes its curry along.
    const [bowl, curry] = seat.serving.food;
    if (curry?.soft && bowl.landed && curry.landed) { bowl.object.attach(curry.object); seat.serving.food.splice(1, 1); }
    seat.leaving.push(seat.serving);
    seat.serving = null;
  }

  private serve(seat: Seat, dish: StageDish, own: "plate" | "bowl", pieces: Piece[], bits: THREE.Mesh[], wait: number, count: number): Serving {
    const root = new THREE.Group();
    const food: Faller[] = [];
    const liquid = own === "bowl";
    const inBowl = liquid && seat.vessel !== "pan";
    const fit = FOOD[inBowl ? "bowl" : seat.vessel];
    let first = 0;
    if (inBowl) {
      const bowl = this.bowl.clone();
      bowl.scale.setScalar(0.72);
      root.add(bowl);
      food.push(faller(bowl, new THREE.Vector3(0, 0.03, 0), { turns: 0.15, scatter: new THREE.Vector2(), weight: 0.9 }));
      first = 0.3;
    }
    // The middle lands first, and the rest arrives around it.
    const order = [...pieces].sort((a, b) => a.home.length() - b.home.length());
    const gap = Math.min(0.13, 0.6 / order.length);
    if (liquid) {
      // A curry is one soft mass: it stretches as it drops, and spreads when it lands.
      const curry = new THREE.Group();
      for (const { mesh, home } of pieces) { const piece = mesh.clone(); piece.position.copy(home); curry.add(piece); }
      curry.scale.setScalar(fit.scale);
      root.add(curry);
      food.push(faller(curry, new THREE.Vector3(0, fit.y, 0), { delay: first, turns: 0.12, scatter: new THREE.Vector2(), weight: 0.8, soft: fit.scale }));
    } else order.forEach(({ mesh, home, size }, index) => {
      const piece = mesh.clone();
      piece.scale.setScalar(fit.scale);
      root.add(piece);
      food.push(faller(piece, home.clone().multiplyScalar(fit.scale).setY(fit.y), { delay: first + index * gap + Math.random() * 0.05, weight: Math.min(1, size * 0.55) }));
    });
    const shade = this.shade.clone();
    shade.scale.setScalar(inBowl ? 0.62 : fit.scale * 1.04);
    shade.position.y = inBowl ? 0.024 : fit.y - 0.03;
    if (seat.vessel === "plate") root.add(shade);

    // In the pan, a curry simmers and its ingredients do the jumping.
    if (liquid && seat.vessel === "pan") for (let k = 0; k < 9; k += 1) {
      const bit = bits[k % bits.length].clone();
      bit.scale.setScalar(0.32 + Math.random() * 0.12);
      root.add(bit);
      const far = 0.3 + Math.random() * 0.5;
      food.push(faller(bit, new THREE.Vector3(Math.cos(k * 2.4) * far, fit.y + 0.12, Math.sin(k * 2.4) * far), { delay: 0.3 + k * 0.07, weight: 0.15, turns: 1 }));
    }

    // Ingredients of this dish: some scatter on the table, some hang in the air.
    const around: Faller[] = [];
    if (count === 1 && bits.length) {
      const landing = seat.vessel === "plate";
      // They stay behind the plate, because the page puts its words in front of it.
      for (let k = 0; k < (landing ? 6 : 0); k += 1) {
        const angle = Math.PI * (1 + (k + 0.2 + Math.random() * 0.6) / 6);
        const far = 1.25 + Math.random() * 0.45;
        const bit = bits[k % bits.length].clone();
        bit.scale.setScalar(0.26 + Math.random() * 0.12);
        around.push(faller(bit, new THREE.Vector3(Math.cos(angle) * far, 0, Math.sin(angle) * far), {
          rest: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6), delay: 0.25 + Math.random() * 0.7, weight: 0, turns: 1 + Math.random(),
        }));
      }
      const spots: [number, number, number][] = [[-1.7, 1.2, -0.7], [1.6, 1.35, -0.9], [2.1, 0.7, -0.5], [-2.2, 0.7, -0.3], [0.35, 1.9, -1.5], [-0.8, 1.6, -0.9]];
      spots.forEach((spot, k) => {
        const bit = bits[(k + 1) % bits.length].clone();
        bit.scale.setScalar(0.38 + Math.random() * 0.16);
        bit.castShadow = false;
        around.push(faller(bit, new THREE.Vector3(...spot), { rest: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 1.2, Math.random() * 6, Math.random())), delay: 0.1 + k * 0.09, sway: 0.09, weight: 0 }));
      });
    }
    for (const { object } of around) this.scene.add(object);

    const steam = dish.hot && !this.still ? Array.from({ length: 6 }, () => {
      const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.steam, transparent: true, depthWrite: false, opacity: 0 }));
      root.add(puff);
      return puff;
    }) : [];
    seat.root.add(root);
    return { name: dish.name, root, food, around, steam, born: this.time + wait, leftAt: Infinity };
  }

  /** Ingredients that drop into the pan, one after another, for as long as nothing is cooking. */
  private rain(seat: Seat, bits: THREE.Mesh[]) {
    if (bits.length && seat.rain.length) return;
    for (const { faller: f } of seat.rain) this.scene.remove(f.object);
    seat.rain = bits.length ? Array.from({ length: 14 }, (_, k) => {
      const object = bits[k % bits.length].clone();
      object.scale.setScalar(0.34 + Math.random() * 0.16);
      this.scene.add(object);
      const angle = Math.random() * 6.3;
      const far = Math.sqrt(Math.random()) * 0.85;
      return { faller: faller(object, new THREE.Vector3(Math.cos(angle) * far, 0.36, Math.sin(angle) * far), { weight: 0.22, turns: 1 + Math.random() }), start: this.time + 0.7 + k * 0.22 };
    }) : [];
  }

  // --- one frame -----------------------------------------------------------------

  private onPointer = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    this.pointer = { x: (event.clientX / innerWidth) * 2 - 1, y: (event.clientY / innerHeight) * 2 - 1 };
  };
  private onVisible = () => {
    cancelAnimationFrame(this.frame);
    if (document.hidden) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  };

  private tick = (now: number) => {
    if (this.closed) return;
    this.frame = requestAnimationFrame(this.tick);
    const passed = (now - this.last) / 1000;
    this.last = now;
    this.watchSpeed(passed);
    this.advance(this.still ? 10 : Math.min(passed, 0.05));
    this.draw();
  };

  /** On a slow device, fewer pixels first, and then no shadows. */
  private watchSpeed(passed: number) {
    this.slow = passed > 0.03 && passed < 0.5 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow < 45) return;
    this.slow = 0;
    if (this.quality > 1) this.quality = Math.max(1, this.quality - 0.5);
    else if (this.sun.castShadow) this.sun.castShadow = false;
    else this.quality = Math.max(0.7, this.quality - 0.15);
  }

  /** Moves everything on by `dt` seconds. */
  advance(dt: number) {
    this.time += dt;
    const step = Math.min(dt, 0.05);
    this.twistSpeed *= Math.exp(-2.4 * step);
    this.twist += this.twistSpeed * step;
    if (Math.abs(this.twistSpeed) < 0.2) this.twist *= Math.exp(-0.5 * step);
    for (const seat of this.seats) this.moveSeat(seat, step);
    this.gone = this.gone.filter((seat) => {
      this.moveSeat(seat, step);
      if (leave(seat.prop, this.time - seat.leftAt) || seat.leaving.length) return true;
      this.scene.remove(seat.root);
      return false;
    });
  }

  private moveSeat(seat: Seat, step: number) {
    const { time } = this;
    const feel = (f: Faller, hit: boolean) => {
      if (!hit || this.still) return;
      seat.y.velocity -= f.weight * 0.9;
      seat.tiltX.velocity += f.home.z * f.weight * 1.6;
      seat.tiltZ.velocity -= f.home.x * f.weight * 1.6;
    };
    // Springs are stiff, so they move in small steps.
    for (let k = 0; k < 4; k += 1) for (const spring of [seat.x, seat.z, seat.y, seat.tiltX, seat.tiltZ]) spring.step(step / 4);
    if (this.still) { seat.x.value = seat.x.target; seat.z.value = seat.z.target; }
    const driving = seat.vessel === "box" && !this.still;
    seat.root.position.set(seat.x.value, Math.max(seat.y.value, -0.05) + (driving ? Math.abs(Math.sin(time * 7)) * 0.035 : 0), seat.z.value + (seat.vessel === "box" ? 0.7 : 0));
    const turning = this.still ? 0 : Math.sin(time * 0.33 + seat.x.target) * 0.42 + this.twist;
    seat.root.rotation.set(seat.tiltX.value + (driving ? Math.sin(time * 5.1) * 0.02 : 0), turning + (seat.vessel === "box" ? 0.5 : 0), seat.tiltZ.value + (driving ? Math.sin(time * 3.7) * 0.03 : 0));
    if (seat.leftAt === Infinity) feel(seat.prop, fall(seat.prop, time - seat.born));

    const { serving } = seat;
    if (serving) {
      const age = time - serving.born;
      serving.food.forEach((f, index) => {
        const lid = f.weight === 0.9 && index === 0; // the small bowl stays put while the food jumps
        if (f.landed && !lid && !f.soft) {
          const tossed = time - this.tossedAt - index * 0.02;
          if (hop(f, tossed, 0.75 + (index % 3) * 0.2)) return;
          if (seat.vessel === "pan" && !this.still) {
            const beat = 2.1 + (index % 4) * 0.23;
            const since = age - f.delay - 1.6 - (index % 5) * 0.31;
            if (since > 0 && hop(f, since % beat, 0.55 + (index % 3) * 0.28)) return;
          }
        }
        feel(f, fall(f, age));
      });
      for (const f of serving.around) {
        fall(f, age);
        if (!this.wide && f.home.x < -1) f.object.visible = false; // the conversation is there
      }
      const shade = serving.root.children.find((child) => (child as THREE.Mesh).geometry?.type === "PlaneGeometry");
      if (shade) shade.visible = serving.food.filter((f) => f.landed).length > serving.food.length * 0.6;
      this.moveSteam(serving, age);
    }
    seat.leaving = seat.leaving.filter((old) => {
      const age = time - old.leftAt;
      for (const child of old.root.children) if ((child as THREE.Mesh).geometry?.type === "PlaneGeometry") child.visible = false;
      this.moveSteam(old, -1);
      // Both lists always run to the end, so nothing stays behind in the air.
      const busy = [...old.food, ...old.around].map((f) => (f.landed || f.object.visible ? leave(f, age) : false)).some(Boolean);
      if (!busy) { seat.root.remove(old.root); for (const f of old.around) this.scene.remove(f.object); }
      return busy;
    });
    for (const drop of seat.rain) {
      const f = drop.faller;
      const own = time - drop.start;
      const sinking = (own - fallTime(f.drop) - 1.4) / 0.7;
      if (sinking > 1) { drop.start = time + Math.random() * 0.8; f.landed = false; f.object.visible = false; continue; }
      feel(f, fall(f, own));
      if (sinking > 0) f.object.position.y -= sinking * 0.3;
    }
  }

  private moveSteam({ steam }: Serving, age: number) {
    steam.forEach((puff, k) => {
      const life = ((age - 1.6) * 0.24 + k / 6) % 1;
      const visible = age > 1.6 && !this.still;
      puff.visible = visible;
      if (!visible) return;
      puff.position.set(Math.sin(k * 2.4 + life * 2.6) * 0.36, 0.35 + life * 1.25, Math.cos(k * 2.4) * 0.3);
      puff.scale.set(0.24 + life * 0.42, 0.4 + life * 0.7, 1);
      puff.material.opacity = Math.sin(life * Math.PI) * 0.36 * Math.min(1, (age - 1.6) / 1.5);
    });
  }

  private fitShadows() {
    const size = this.reach + 1.2;
    Object.assign(this.sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.5, far: 22 });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  /** Draws the scene so that the plate sits exactly in the slot. */
  draw() {
    const slot = this.slot();
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!slot || !slot.width || !width || !height) return;
    if (this.renderer.getPixelRatio() !== this.quality || this.canvas.width !== Math.floor(width * this.quality) || this.canvas.height !== Math.floor(height * this.quality)) {
      this.renderer.setPixelRatio(this.quality);
      this.renderer.setSize(width, height, false);
    }
    const frame = this.canvas.getBoundingClientRect();
    const goal = { x: slot.left - frame.left + slot.width / 2, y: slot.top - frame.top + slot.height / 2, zoom: Math.min(slot.width / 2, slot.height / 1.62) / this.reach };
    const ease = this.zoom === 0 || this.still ? 1 : 0.085;
    this.zoom += (goal.zoom - this.zoom) * ease;
    this.centre.x += (goal.x - this.centre.x) * ease;
    this.centre.y += (goal.y - this.centre.y) * ease;
    if (!this.still) for (const axis of ["x", "y"] as const) this.look[axis] += (this.pointer[axis] - this.look[axis]) * 0.05;

    const up = ELEVATION + this.look.y * 0.12;
    const round = -this.look.x * 0.3;
    this.camera.position.set(Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up)).multiplyScalar(CAMERA_DISTANCE);
    this.camera.lookAt(0, 0.12, 0);
    this.camera.aspect = width / height;
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / (2 * CAMERA_DISTANCE * this.zoom)));
    this.camera.setViewOffset(width, height, width / 2 - this.centre.x, height / 2 - this.centre.y, width, height);
    this.renderer.render(this.scene, this.camera);
  }
}
