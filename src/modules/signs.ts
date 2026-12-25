import * as THREE from 'three';
import { contains, signedArea } from '../geo/geometry.ts';
import type { Building, Details } from '../geo/types.ts';
import { FLOOR, look } from '../scene/look.ts';
import { hash } from '../sim/movers.ts';
import type { Layer, Moment, Site } from './layer.ts';

const [COLS, ROWS] = [4, 32];
const SLOTS = COLS * ROWS;
const RANGE = 130;
const BOARDS = ['#17191c', '#f3efe6', '#7d1f22', '#1c3a2e', '#1d2f52', '#e9e4d8', '#2b2320', '#b5452c', '#0f4c5c', '#d9a441'];
const FONTS = ['700 40px "Gabarito Variable"', '600 38px Georgia, serif', '700 36px "Helvetica Neue", Arial', '700 38px Futura, "Trebuchet MS"', 'italic 600 40px Georgia, serif', '800 36px "Avenir Next", Arial'];
const CLOTH = ['#7b2326', '#1f4a3a', '#22365c', '#2a2a2c', '#a5552e', '#d8cdb6'];

/** The colours people know these by: the board, then the letters. Names only, no logos. */
const KNOWN: [RegExp, string, string][] = [
  [/^starbucks/i, '#00623b', '#ffffff'], [/^walgreens/i, '#e31837', '#ffffff'], [/^wells fargo/i, '#c8102e', '#ffd24a'], [/^chase/i, '#ffffff', '#1660a8'],
  [/^bank of america/i, '#ffffff', '#c4122f'], [/^citibank/i, '#ffffff', '#0a5ca8'], [/^u\.?s\.? bank/i, '#0c2074', '#ffffff'], [/^peet/i, '#2b1d14', '#d9b676'],
  [/^philz/i, '#3a2417', '#f2e3c2'], [/^blue bottle/i, '#ffffff', '#0a86c4'], [/^subway$/i, '#00793a', '#ffd100'], [/^mcdonald/i, '#c8102e', '#ffc72c'],
  [/^burger king/i, '#f5ebdc', '#d62300'], [/^(kfc|taco bell)/i, '#e4002b', '#ffffff'], [/^jack in the box/i, '#e2202c', '#ffffff'], [/^ihop/i, '#ffffff', '#0a5cab'],
  [/^t-mobile|^metro by/i, '#e20074', '#ffffff'], [/^at&t/i, '#ffffff', '#0a8fd0'], [/^verizon/i, '#ffffff', '#d5001c'], [/^cvs/i, '#ffffff', '#cc0000'],
  [/^target$/i, '#ffffff', '#cc0000'], [/^safeway/i, '#ffffff', '#d9141e'], [/^whole foods/i, '#00674b', '#ffffff'], [/^trader joe/i, '#b5121b', '#ffffff'],
  [/^the ups store/i, '#4b2c17', '#ffb500'], [/^fedex/i, '#ffffff', '#4d148c'], [/^7-eleven/i, '#ffffff', '#00753e'], [/^(shell|76)$/i, '#e8461c', '#ffffff'],
  [/^chevron/i, '#ffffff', '#0a5aa5'], [/^macy/i, '#ffffff', '#d0021b'], [/^chipotle/i, '#451400', '#ffffff'], [/^panda express/i, '#d02b2e', '#ffffff'],
  [/^gino and carlo/i, '#1f5a41', '#eef0e4'], [/^sotto mare/i, '#17181a', '#f1ece0'],
  [/^super duper/i, '#f7941d', '#ffffff'], [/^sightglass|^ritual/i, '#1b1b1c', '#f4f1ea'], [/^bi-rite/i, '#1f5f3b', '#ffffff'], [/^the home depot|^home depot/i, '#f96302', '#ffffff'],
];
/** Shops drawn by hand in part of a building, which hang their own signs. */
const BY_HAND = /^(cafe tosca|molinari delicatessen|original joe's|tony's pizza napoletana|the saloon|the stinking rose|golden boy pizza|savoy tivoli|big al's|broadway cigar & liquors|piazza pellegrini|bimbo's 365 club|green tortoise hostel|score|san francisco fire station 28|north beach swimming pool|north beach clubhouse|san remo hotel|mama's on washington square|frankie.s java house)$/i;
/** Places with a sign standing out from the wall, read from the bottom up. */
const TALL = /^(theatre|cinema|music_venue|hotel|motel|hostel)$/;
const SHOWS = /^(theatre|cinema|music_venue)$/;
const QUIET = /^(bank|place_of_worship|library|school|college|university|hospital|police|fire_station|courthouse|townhall|museum|community_centre|parking|fuel|post_office)$/;

type Shop = Details['shops'][number];

/** Whether a bay window pushes out over a shop, low enough to hide a board on the wall behind it. */
export function underBay(s: Shop, up: number, buildings: Building[], site: Pick<Site, 'ground'>): boolean {
  const a = (s.turn * Math.PI) / 180;
  const [e, n] = [s.at[0] - Math.sin(a) * 1.2, s.at[1] - Math.cos(a) * 1.2];
  const i = buildings.findIndex((b) => !(b.base > 0) && Math.abs(b.rings[0][0][0] - e) < 90 && Math.abs(b.rings[0][0][1] - n) < 90 && contains(b.rings[0], e, n));
  if (i < 0 || !look(buildings[i], i).bays) return false;
  const ring = signedArea(buildings[i].rings[0]) > 0 ? buildings[i].rings[0] : [...buildings[i].rings[0]].reverse();
  // Bays start one storey above the lowest ground the building touches.
  if (Math.min(...ring.map((p) => site.ground(...p))) - 0.3 + FLOOR > up + 3.45) return false;
  return ring.some((p, k) => {
    const q = ring[(k + 1) % ring.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 5 || len > 16) return false;
    const d = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    const along = (s.at[0] - p[0]) * d[0] + (s.at[1] - p[1]) * d[1];
    const off = (s.at[0] - p[0]) * d[1] - (s.at[1] - p[1]) * d[0];
    return along > 0 && along < len && Math.abs(off) < 1.2 && d[1] * Math.sin(a) - d[0] * Math.cos(a) > 0.8;
  });
}

/** Real shop names on their buildings. Only the nearest are drawn, all on one shared image. */
export class Signs implements Layer {
  object = new THREE.Group();
  /** `under` is worked out when a sign first goes up, since it means looking through the whole district's buildings. */
  private shops: { s: Shop; up: number; under?: boolean }[];
  private isUnder: (s: Shop, up: number) => boolean;
  private slots: (number | null)[] = Array(SLOTS).fill(null);
  private last = new THREE.Vector3(Infinity, 0, 0);
  private canvas = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private boards: THREE.InstancedMesh;
  private awnings: THREE.InstancedMesh;
  private blades: THREE.InstancedMesh;

  constructor(shops: Shop[], site: Site, buildings: Building[]) {
    this.shops = shops.filter((s) => !s.signed && !BY_HAND.test(s.name)).map((s) => {
      const a = (s.turn * Math.PI) / 180;
      const up = site.floor(s.at[0] + Math.sin(a) * 1.5, s.at[1] + Math.cos(a) * 1.5);
      return { s, up };
    });
    this.isUnder = (s, up) => !s.building && underBay(s, up, buildings, site);
    this.canvas.width = 512 * COLS;
    this.canvas.height = 64 * ROWS;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;

    const board = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
    board.setAttribute('slot', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SLOTS }, (_, i) => i), 1));
    const face = new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.5 });
    face.onBeforeCompile = (s) => {
      s.uniforms.uNight = site.night;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float slot; varying float vFront;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          vFront = step(0.5, normal.z);
          vec2 inset = mix(vec2(0.01, 0.06), uv, vFront);
          vMapUv = (vec2(mod(slot, ${COLS}.0), floor(slot / ${COLS}.0)) + inset) / vec2(${COLS}.0, ${ROWS}.0);`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uNight; varying float vFront;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uNight * vFront * 0.85;');
    };
    this.boards = new THREE.InstancedMesh(board, face, SLOTS);

    // The same name on both sides of a board turned on its end.
    const blade = new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
    const [at, facing, uv] = ['position', 'normal', 'uv'].map((n) => blade.getAttribute(n));
    for (let i = 0; i < at.count; i++) if (Math.abs(facing.getX(i)) > 0.5) uv.setXY(i, at.getY(i) + 0.5, facing.getX(i) > 0 ? at.getZ(i) : 1 - at.getZ(i));
    blade.setAttribute('slot', board.getAttribute('slot'));
    const sides = face.clone();
    sides.customProgramCacheKey = () => 'blade';
    sides.onBeforeCompile = (s, r) => {
      face.onBeforeCompile(s, r);
      s.vertexShader = s.vertexShader.replace('step(0.5, normal.z)', 'step(0.5, abs(normal.x))');
    };
    this.blades = new THREE.InstancedMesh(blade, sides, SLOTS);

    // A sloped cloth with a short hanging edge.
    const cloth = new THREE.BufferGeometry();
    const v = [[-0.5, 0, 0], [0.5, 0, 0], [0.5, -0.55, 1], [-0.5, -0.55, 1], [0.5, -0.78, 1], [-0.5, -0.78, 1]];
    const tris = [[0, 3, 2], [0, 2, 1], [3, 5, 4], [3, 4, 2]];
    cloth.setAttribute('position', new THREE.Float32BufferAttribute([...tris.flat().flatMap((i) => v[i]), 0, 0, 0, 0, 0, 0, 0, 0, 0].slice(0, 36), 3));
    cloth.computeVertexNormals();
    this.awnings = new THREE.InstancedMesh(cloth, new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }), SLOTS);
    for (const m of [this.boards, this.awnings, this.blades]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      for (let i = 0; i < SLOTS; i++) m.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    }
    this.object.add(this.boards, this.awnings, this.blades);
  }

  /** Takes down the signs of buildings that are made by hand. */
  without(buildings: string[]) {
    this.shops = this.shops.filter(({ s }) => !s.building || !buildings.includes(s.building.split('#')[0]));
  }

  private paint(slot: number, { name }: Shop, seed: number) {
    const c = this.canvas.getContext('2d')!;
    // The first row of slots is at the bottom of the image.
    const [x, y] = [(slot % COLS) * 512, (ROWS - 1 - Math.floor(slot / COLS)) * 64];
    const known = KNOWN.find(([k]) => k.test(name));
    const ground = known?.[1] ?? BOARDS[Math.floor(hash(seed) * BOARDS.length)];
    const pale = new THREE.Color(ground).getHSL({ h: 0, s: 0, l: 0 }).l > 0.5;
    c.save();
    c.beginPath();
    c.rect(x, y, 512, 64);
    c.clip();
    c.fillStyle = ground;
    c.fillRect(x, y, 512, 64);
    c.fillStyle = known ? known[2] : pale ? '#26221e' : hash(seed + 5) < 0.25 ? '#f0c869' : '#f7f3ea';
    c.font = FONTS[Math.floor(hash(seed + 2) * FONTS.length)];
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(name, x + 256, y + 34, 484);
    c.restore();
  }

  update({ focus }: Moment) {
    if (Math.hypot(focus.x - this.last.x, focus.z - this.last.z) < 14) return;
    this.last.copy(focus);
    const near = this.shops
      .map(({ s }, i) => ({ i, d: Math.hypot(s.at[0] - focus.x, s.at[1] + focus.z) }))
      .filter((n) => n.d < RANGE)
      .sort((a, b) => a.d - b.d)
      .slice(0, SLOTS);
    const wanted = new Set(near.map((n) => n.i));
    const held = new Set(this.slots.filter((i) => i !== null && wanted.has(i)));
    const free = this.slots.flatMap((i, slot) => (i === null || !wanted.has(i) ? [slot] : []));
    const o = new THREE.Object3D();
    const hide = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const slot of free) {
      if (this.slots[slot] === null) continue;
      this.slots[slot] = null;
      this.boards.setMatrixAt(slot, hide);
      this.awnings.setMatrixAt(slot, hide);
      this.blades.setMatrixAt(slot, hide);
    }
    let painted = false;
    for (const { i } of near) {
      if (held.has(i)) continue;
      const slot = free.pop()!;
      const { s, up } = this.shops[i];
      const under = (this.shops[i].under ??= this.isUnder(s, up));
      this.slots[slot] = i;
      this.paint(slot, s, i + 1);
      painted = true;
      const a = (s.turn * Math.PI) / 180;
      // Somewhere with a building to itself can afford a bigger sign.
      const whole = !!s.building && !QUIET.test(s.kind);
      const show = whole && SHOWS.test(s.kind);
      const wide = Math.max(1.6, Math.min(s.width * 0.92, (1.2 + s.name.length * 0.2) * (show ? 1.9 : whole ? 1.5 : 1)));
      const high = whole ? THREE.MathUtils.clamp((s.height ?? 9) - 1, 2.7, 3.9) : 3.1;
      o.position.set(s.at[0], up + high, -s.at[1]);
      o.rotation.set(0, Math.PI - a, 0);
      // Theatres have a canopy over the pavement, with the name along its edge.
      o.scale.set(wide, wide / 8 + 0.12, show ? 2.2 : 0.14);
      o.updateMatrix();
      if (under) {
        // Under a bay window the name goes along the front edge of the awning.
        o.position.set(s.at[0] + Math.sin(a) * 1.13, up + high - 1.02, -s.at[1] - Math.cos(a) * 1.13);
        o.scale.set(wide * 0.8, wide * 0.1 + 0.08, 0.05);
        o.updateMatrix();
      }
      this.boards.setMatrixAt(slot, o.matrix);
      if (under) o.position.set(s.at[0], up + high, -s.at[1]);
      const upright = whole && TALL.test(s.kind) && (s.height ?? 0) > 9;
      const long = Math.min(9, (s.height ?? 9) - high - 1.6, 1.5 + s.name.length * 0.42);
      if (upright && long > 2.4) {
        o.position.y = up + high + 0.9 + long / 2;
        o.scale.set(0.24, long, long / 8 + 0.25);
        o.updateMatrix();
        this.blades.setMatrixAt(slot, o.matrix);
      }
      const covered = under || (!show && !QUIET.test(s.kind) && hash(i + 40) < 0.42);
      o.position.y = up + high - 0.32;
      o.scale.set(covered ? wide + 0.2 : 0, covered ? 1 : 0, covered ? 1.15 : 0);
      o.updateMatrix();
      this.awnings.setMatrixAt(slot, o.matrix);
      this.awnings.setColorAt(slot, new THREE.Color(CLOTH[Math.floor(hash(i + 60) * CLOTH.length)]));
    }
    if (painted) this.texture.needsUpdate = true;
    this.boards.instanceMatrix.needsUpdate = this.awnings.instanceMatrix.needsUpdate = this.blades.instanceMatrix.needsUpdate = true;
    if (this.awnings.instanceColor) this.awnings.instanceColor.needsUpdate = true;
  }
}
