import * as THREE from 'three';
import type { Move } from '../play/tricks.ts';
import { merge, piece } from '../scene/shapes.ts';

/**
 * How someone sits on what they're riding. Hands and feet are put where the grips and pegs
 * are, and the elbows and knees work themselves out from there.
 */
export interface Pose {
  /** The hips: forward and up. */
  hips: [number, number];
  /** How far the back leans, in radians. */
  lean: number;
  /** Where the right hand holds on. The left is mirrored. Without it, the arms balance. */
  grip?: [number, number, number];
  /** Where the right ankle goes, and the left when it isn't simply mirrored. */
  foot: [number, number, number];
  left?: [number, number, number];
  /** Feet go round with the cranks: the middle and the length of the crank. */
  crank?: [x: number, y: number, r: number];
  /** Sits to one side, in metres. */
  side?: number;
  /** Stands turned to one side, like a skater. */
  yaw?: number;
  /** Which kind of helmet goes with it. */
  helmet?: 'open' | 'full' | 'cycle';
  /** Pushes off with one foot to get going. */
  kicks?: boolean;
}

type M4 = THREE.Matrix4;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
// Where the joints are on someone standing up. The right side is z above 0.
const HIP = 0.9;
const LEG = [v(0, 0.9, 0.0765), v(0.012, 0.5, 0.085), v(-0.01, 0.075, 0.085)];
const ARM = [v(0, 1.4, 0.185), v(-0.02, 1.13, 0.225), v(0.072, 0.88, 0.217)];
const mirror = (p: THREE.Vector3, s: number) => v(p.x, p.y, p.z * s);

/** Turns one bone from where it rests to where it should be. `bend` says which way the joint points. */
function bone(from: [THREE.Vector3, THREE.Vector3, THREE.Vector3], to: [THREE.Vector3, THREE.Vector3, THREE.Vector3]): M4 {
  const frame = ([a, b, bend]: [THREE.Vector3, THREE.Vector3, THREE.Vector3]) => {
    const x = b.clone().sub(a).normalize();
    const z = x.clone().cross(bend).normalize();
    return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(a);
  };
  return frame(to).multiply(frame(from).invert());
}
/** Finds the elbow or knee between two ends. */
function joint(a: THREE.Vector3, c: THREE.Vector3, upper: number, lower: number, bend: THREE.Vector3): { mid: THREE.Vector3; end: THREE.Vector3 } {
  const way = c.clone().sub(a);
  const d = Math.min(way.length(), (upper + lower) * 0.998);
  way.normalize();
  const along = (upper * upper - lower * lower + d * d) / (2 * d);
  const out = bend.clone().addScaledVector(way, -bend.dot(way)).normalize();
  return { mid: a.clone().addScaledVector(way, along).addScaledVector(out, Math.sqrt(Math.max(0, upper * upper - along * along))), end: a.clone().addScaledVector(way, d) };
}

/** Somewhere between riding and sitting on the ground, feet out in front. */
function tumble(p: Pose, k: number): Pose {
  const mix = (a: number, b: number) => a + (b - a) * k;
  const foot = ([x, y, z]: [number, number, number], s: number): [number, number, number] => [mix(x, 0.1), mix(y, 0.08) + Math.sin(k * Math.PI) * 0.12, mix(z, s * 0.15)];
  return { ...p, hips: [mix(p.hips[0], -0.55), mix(p.hips[1], 0.17)], lean: mix(p.lean, -0.52), yaw: mix(p.yaw ?? 0, 0), foot: foot(p.foot, 1), left: foot(p.left ?? [p.foot[0], p.foot[1], -p.foot[2]], -1), kicks: false };
}

export class Rider {
  /** Hips, chest, head, then thigh, shin, foot, upper arm, forearm and hand for the right and left. */
  readonly bones = { value: Array.from({ length: 15 }, () => new THREE.Matrix4()) };
  readonly on = { value: 0 };
  private person: THREE.Mesh | null = null;
  readonly helmets = new THREE.Group();
  private caps: Record<string, THREE.Mesh> = {};

  /** Teaches a figure's material to follow the bones, and its shadow too. */
  dress(person: THREE.Mesh) {
    const teach = (m: THREE.Material, lit: boolean) => {
      const before = m.onBeforeCompile;
      m.customProgramCacheKey = () => `rider-${lit}`;
      m.onBeforeCompile = (s, r) => {
        before.call(m, s, r);
        Object.assign(s.uniforms, { uBones: this.bones, uRiding: this.on });
        const place = `mat4 pose = mat4(1.0);
          if (uRiding > 0.5) {
            float y = position.y;
            if (part.y == 0.0 || (part.z < 1.0 && abs(part.y) < 0.9)) {
              pose = uBones[0] * (1.0 - smoothstep(0.9, 1.12, y)) + uBones[1] * smoothstep(0.9, 1.12, y);
              pose = pose * (1.0 - smoothstep(1.46, 1.54, y)) + uBones[2] * smoothstep(1.46, 1.54, y);
            } else {
              bool leg = abs(part.y) > 0.9; bool right = leg == (part.y > 0.0);
              int at = (right ? 3 : 9) + (leg ? 0 : 3);
              float knee = leg ? smoothstep(0.57, 0.43, y) : smoothstep(1.2, 1.06, y);
              float end = leg ? smoothstep(0.13, 0.08, y) : smoothstep(0.91, 0.87, y);
              pose = (uBones[at] * (1.0 - knee) + uBones[at + 1] * knee) * (1.0 - end) + uBones[at + 2] * end;
            }
          }`;
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${lit ? '' : 'attribute vec4 part;'} uniform mat4 uBones[15]; uniform float uRiding;`);
        if (lit) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `${place}\nvec3 objectNormal = normalize(mat3(pose) * normal);`);
        s.vertexShader = s.vertexShader.replace('#include <project_vertex>', 'if (uRiding > 0.5) transformed = (pose * vec4(position, 1.0)).xyz;\n#include <project_vertex>');
        if (!lit) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${place}`);
      };
    };
    teach(person.material as THREE.Material, true);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    teach(depth, false);
    person.customDepthMaterial = depth;
    this.person = person;
    this.helmets.matrixAutoUpdate = false;
    person.add(this.helmets);
  }

  /** Lets go, and stands on their own feet. */
  rest() {
    this.on.value = 0;
    this.person?.position.set(0, 0, 0);
    this.helmets.visible = false;
  }

  /**
   * `turn` is how far the pedals have gone round and `steer` how far the bars are turned, in radians.
   * `push` runs from 0 to 1 through each kick, or is null when just rolling. `roll` is the lean into a bend.
   * `move` is a skateboard trick, `soak` how far the knees give on landing,
   * and `fall` how far they've come down on their backside.
   */
  sit(p: Pose, { turn = 0, steer = 0, push = null as number | null, roll = 0, speed = 0, time = 0, head = 0, move = null as Move | null, soak = 0, fall = 0 }) {
    if (fall) p = tumble(p, fall);
    this.on.value = 1;
    this.person?.position.set(0, 0, p.side ?? 0);
    const b = this.bones.value;
    const yaw = p.yaw ?? 0;
    // Crouch a little when going fast, and with each push.
    const low = p.kicks ? Math.min(0.05, speed * 0.004) + (push === null ? 0 : 0.05 * Math.sin(push * Math.PI)) + (move?.tuck ?? 0) * 0.2 + soak * 0.16 : 0;
    const hips = v(p.hips[0], p.hips[1] - low + Math.sin(time * 9) * 0.0016 * Math.min(speed, 8), -roll * 0.05);
    const lean = p.lean + Math.min(0.12, speed * 0.005);
    const set = (m: M4, l: number) => m.makeTranslation(hips).multiply(new THREE.Matrix4().makeRotationY(-yaw)).multiply(new THREE.Matrix4().makeRotationZ(-l)).multiply(new THREE.Matrix4().makeTranslation(0, -HIP, 0));
    set(b[0], lean * 0.35);
    set(b[1], lean);
    // The head stays up and looks where they're going.
    const neck = v(0, 1.48, 0).applyMatrix4(b[1]);
    b[2].makeTranslation(neck).multiply(new THREE.Matrix4().makeRotationX(-roll * 0.35)).multiply(new THREE.Matrix4().makeRotationY(-head - yaw * 0.25 - steer * 0.4)).multiply(new THREE.Matrix4().makeRotationZ(-lean * 0.22)).multiply(new THREE.Matrix4().makeTranslation(0, -1.48, 0));
    const facing = v(Math.cos(yaw), 0, Math.sin(yaw));
    const side = v(-Math.sin(yaw), 0, Math.cos(yaw));
    for (const s of [1, -1]) {
      const at = s > 0 ? 3 : 9;
      const [H, K, A] = LEG.map((q) => mirror(q, s));
      let foot = p.crank
        ? v(p.crank[0] + Math.cos(turn + (s > 0 ? 0 : Math.PI)) * p.crank[2], p.crank[1] - Math.sin(turn + (s > 0 ? 0 : Math.PI)) * p.crank[2] + 0.075, s * 0.115)
        : s < 0 && p.left ? v(...p.left) : v(p.foot[0], p.foot[1], p.foot[2] * s);
      let tip = 0;
      if (move) {
        // Feet ride up with the nose, lift clear while the board turns, and the front one flicks it.
        foot = foot.clone().add(v(0, Math.max(-0.05, Math.sin(move.nose) * foot.x) + move.clear, s < 0 ? move.out : 0));
        tip = -move.nose * 0.6;
      }
      if (s > 0 && push !== null) {
        // Down on the road, back along it, then up on to the deck again.
        const down = Math.min(1, push / 0.18, (1 - push) / 0.3);
        const sweep = push < 0.18 ? 1 : push < 0.7 ? 1 - (push - 0.18) / 0.26 : -1 + ((push - 0.7) / 0.3) * 1.3;
        foot = foot.clone().lerp(v(p.hips[0] + 0.08 + sweep * 0.3, 0.085 + (push > 0.7 ? 0.14 * Math.sin(((push - 0.7) / 0.3) * Math.PI) : 0), 0.2), down);
        tip = sweep < 0 ? -sweep * 0.7 : 0;
      }
      const hip = H.clone().applyMatrix4(b[0]);
      const ahead = facing.clone().multiplyScalar(1).addScaledVector(side, s * (yaw ? 0.35 : 0.16)).add(v(0, 0.2, 0));
      const k = joint(hip, foot, H.distanceTo(K), K.distanceTo(A), ahead);
      b[at].copy(bone([H, K, v(1, 0, 0)], [hip, k.mid, ahead]));
      b[at + 1].copy(bone([K, A, v(1, 0, 0)], [k.mid, k.end, ahead]));
      b[at + 2].makeTranslation(k.end).multiply(new THREE.Matrix4().makeRotationY(-(yaw ? yaw : s * 0.07))).multiply(new THREE.Matrix4().makeRotationZ(-tip)).multiply(new THREE.Matrix4().makeTranslation(-A.x, -A.y, -A.z));

      const [S, E, W] = ARM.map((q) => mirror(q, s));
      const shoulder = S.clone().applyMatrix4(b[1]);
      let hand: THREE.Vector3;
      if (p.grip) {
        // The bars turn about the steering column.
        const [gx, gy, gz] = p.grip;
        const z = gz * s;
        hand = v(gx - Math.sin(steer) * z - 0.035, gy + 0.03, z * Math.cos(steer));
      } else hand = shoulder.clone().addScaledVector(side, s * (0.34 + roll * s * 0.1)).addScaledVector(facing, 0.1 + 0.05 * Math.sin(time * 1.7 + s)).add(v(0, -0.27 + Math.sin(time * 2.1 + s) * 0.03 - roll * s * 0.2 + (move?.tuck ?? 0) * 0.3 + soak * 0.1, 0));
      // Hands go down behind to break the fall.
      if (fall) hand.lerp(v(-0.98, 0.075, s * 0.3), fall);
      const out = v(-0.45, p.lean > 0.6 ? -0.5 : -0.75, s * 0.75).applyAxisAngle(v(0, 1, 0), -yaw);
      const e = joint(shoulder, hand, S.distanceTo(E), E.distanceTo(W), out);
      b[at + 3].copy(bone([S, E, v(-1, 0, 0)], [shoulder, e.mid, out]));
      // The forearm turns with the upper arm, so the sleeve doesn't wring itself at the elbow.
      const swung = new THREE.Quaternion().setFromUnitVectors(e.mid.clone().sub(shoulder).normalize(), e.end.clone().sub(e.mid).normalize());
      const upper = e.mid.clone().sub(shoulder).normalize();
      const fore = out.clone().addScaledVector(upper, -out.dot(upper)).normalize().applyQuaternion(swung);
      b[at + 4].copy(bone([E, W, v(-1, 0, 0)], [e.mid, e.end, fore]));
      // Hands level out to lie over the grips.
      const flat = p.grip ? e.end.clone().add(v(0.07, -0.02, 0)) : e.end.clone().add(e.end.clone().sub(e.mid).multiplyScalar(0.3));
      b[at + 5].copy(bone([W, W.clone().add(v(0.03, -0.06, 0)), v(-1, 0, 0)], [e.end, flat, v(0, -1, 0)]));
    }
    this.helmets.visible = !!p.helmet;
    if (p.helmet) {
      const cap = (this.caps[p.helmet] ??= this.helmet(p.helmet));
      for (const c of Object.values(this.caps)) c.visible = c === cap;
      this.helmets.matrix.copy(b[2]);
    }
  }

  private helmet(kind: NonNullable<Pose['helmet']>): THREE.Mesh {
    const g: THREE.BufferGeometry[] = [];
    if (kind === 'cycle') {
      // A foam shell with five vents, a peak and a chin strap.
      const crown = (r: number) => new THREE.SphereGeometry(r, 32, 14, 0, Math.PI * 2, 0, 1.5).scale(1.2, 1.09, 1.04).rotateZ(0.1).translate(-0.014, 1.675, 0);
      g.push(piece(crown(0.121), { color: '#e9ebe9', shine: 0.55 }));
      g.push(piece(new THREE.TorusGeometry(0.12, 0.008, 6, 36).rotateX(Math.PI / 2).scale(1.2, 1, 1.04).rotateZ(0.1).translate(-0.013, 1.68, 0), { color: '#23272b', shine: 0.3 }));
      for (let i = -2; i <= 2; i++) g.push(piece(new THREE.TorusGeometry(0.1, 0.0065, 5, 24, 1.7).scale(1.46, 1.325, 1.6).rotateZ(0.72).rotateX(i * 0.3).translate(-0.014, 1.675, 0), { color: '#1d2125', shine: 0.2 }));
    } else {
      const full = kind === 'full';
      const deep = full ? 2.55 : 1.78;
      const color = full ? '#23272c' : '#efe9da';
      g.push(piece(new THREE.SphereGeometry(0.134, 40, 26, 0, Math.PI * 2, 0, deep).scale(1.06, 1.04, 0.96).rotateZ(full ? -0.12 : 0.2).translate(full ? 0.004 : -0.012, 1.672, 0), { color, shine: 0.85 }));
      if (full) g.push(piece(new THREE.SphereGeometry(0.139, 30, 12, Math.PI * 0.7, Math.PI * 0.6, 1.12, 0.72).scale(1.06, 1.04, 0.96).translate(0.006, 1.672, 0), { color: '#141b22', shine: 1 }));
      else {
        // A stripe over the top, a short peak and a strap.
        g.push(piece(new THREE.TorusGeometry(0.136, 0.006, 5, 36, Math.PI).scale(1.06, 1.04, 4.2).rotateZ(0.12).translate(-0.012, 1.672, 0), { color: '#b4472f', shine: 0.8 }));
        g.push(piece(new THREE.SphereGeometry(0.075, 24, 8, 0, Math.PI * 2, 0, 1.5).scale(0.95, 0.24, 1.35).rotateZ(-0.12).translate(0.108, 1.7, 0), { color: '#1a1c1f', shine: 0.7 }));
        for (const s of [-1, 1]) g.push(piece(new THREE.CapsuleGeometry(0.0055, 0.13, 3, 6).rotateZ(-0.35).rotateX(s * 0.32).translate(0.028, 1.6, s * 0.088), { color: '#3b2a20' }));
      }
    }
    const m = new THREE.Mesh(merge(g), (this.helmets.parent as THREE.Mesh).userData.trim as THREE.Material);
    m.castShadow = true;
    this.helmets.add(m);
    return m;
  }
}
