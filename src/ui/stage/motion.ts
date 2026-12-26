/** How one thing moves: it falls, bounces and settles, can be tossed, and later flies away. Pure functions of time. */
import * as THREE from "three";

const GRAVITY = 17;
const RISE = 26;
const DIP = 0.14; // seconds of crouching before something flies off

export interface Faller {
  object: THREE.Object3D;
  home: THREE.Vector3;
  rest: THREE.Quaternion;
  delay: number;
  drop: number;
  axis: THREE.Vector3;
  turns: number;
  scatter: THREE.Vector2;
  /** How hard it lands, for the plate to feel. */
  weight: number;
  /** Things that hang in the air sway by this much. */
  sway: number;
  /** Set for a curry: its normal size. It stretches as it falls and spreads as it lands. */
  soft: number;
  landed: boolean;
}

export function faller(object: THREE.Object3D, home: THREE.Vector3, options: Partial<Faller> = {}): Faller {
  const spin = Math.random() * Math.PI * 2;
  return {
    object, home, rest: new THREE.Quaternion(), delay: 0, drop: 5.4, axis: new THREE.Vector3(Math.cos(spin), 0.25, Math.sin(spin)).normalize(),
    turns: 0.5 + Math.random() * 0.7, scatter: new THREE.Vector2((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9), weight: 0.3, sway: 0, soft: 0, landed: false, ...options,
  };
}

export const fallTime = (drop: number) => Math.sqrt((2 * drop) / GRAVITY);

const turn = new THREE.Quaternion();
function place(f: Faller, x: number, y: number, z: number, angle: number) {
  f.object.visible = true;
  f.object.position.set(f.home.x + x, f.home.y + y, f.home.z + z);
  f.object.quaternion.copy(f.rest).premultiply(turn.setFromAxisAngle(f.axis, angle));
}

/** Falling in, `t` seconds after its serving was called. Returns true at the moment it touches down. */
export function fall(f: Faller, t: number): boolean {
  const own = t - f.delay;
  if (own < 0) { f.object.visible = false; return false; }
  const time = fallTime(f.drop);
  if (f.soft) {
    const splash = own < time ? -0.42 * Math.min(1, own / time) : 0.16 * Math.sin((own - time) * 17) * Math.exp(-(own - time) * 5) - 0.42 * Math.exp(-(own - time) * 22);
    f.object.scale.set(f.soft * (1 + splash), f.soft * (1 - splash * 2.2), f.soft * (1 + splash));
  }
  if (own < time) {
    const left = 1 - own / time;
    place(f, f.scatter.x * left, f.drop - (GRAVITY * own * own) / 2, f.scatter.y * left, f.turns * Math.PI * 2 * left);
    return false;
  }
  let after = own - time;
  if (f.sway) {
    // It overshoots like something on elastic, and then hangs there.
    const settle = Math.exp(-3.2 * after);
    place(f, Math.sin(own * 0.6 + f.delay * 9) * f.sway * 0.4, -Math.sin(after * 7) * 0.5 * settle + Math.sin(after * 1.1) * f.sway, 0, after * 0.35);
  } else {
    let speed = f.soft ? 0.001 : GRAVITY * time * 0.17;
    let y = 0, angle = 0;
    for (let bounce = 0; bounce < 3; bounce += 1) {
      const length = (2 * speed) / GRAVITY;
      if (after < length) { y = speed * after - (GRAVITY * after * after) / 2; angle = Math.sin((after / length) * Math.PI) * 0.16 / (bounce + 1); break; }
      after -= length;
      speed *= 0.42;
    }
    place(f, 0, y, 0, angle);
  }
  const touched = !f.landed;
  f.landed = true;
  return touched;
}

/** One hop with a full flip, `t` seconds after the toss. Returns false when it is over. */
export function hop(f: Faller, t: number, height: number): boolean {
  const length = 2 * Math.sqrt((2 * height) / GRAVITY);
  if (t < 0 || t > length) return false;
  const k = t / length;
  place(f, 0, 4 * height * k * (1 - k), 0, (k * k * (3 - 2 * k)) * Math.PI * 2);
  return true;
}

/** Flying off upwards. Returns false once it is out of sight. */
export function leave(f: Faller, t: number): boolean {
  const own = t - f.delay * 0.35;
  if (own < 0) return true;
  if (own < DIP) { place(f, 0, -0.05 * Math.sin((own / DIP) * Math.PI), 0, 0); return true; }
  const up = own - DIP;
  const y = (RISE * up * up) / 2;
  if (y > 8) { f.object.visible = false; return false; }
  place(f, f.scatter.x * up * 1.4, y, f.scatter.y * up * 1.4, up * f.turns * 6);
  return true;
}

/** A value on a spring, for the plate that gives under the food. */
export class Spring {
  velocity = 0;
  constructor(public value = 0, public target = 0, private stiffness = 260, private damping = 17) {}
  step(dt: number) {
    this.velocity += ((this.target - this.value) * this.stiffness - this.velocity * this.damping) * dt;
    this.value += this.velocity * dt;
    return this.value;
  }
}
