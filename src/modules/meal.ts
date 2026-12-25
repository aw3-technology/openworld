import * as THREE from 'three';
import type { Point } from '../geo/types.ts';
import { merge, piece } from '../scene/shapes.ts';
import { hash } from '../sim/movers.ts';

/**
 * Sitting down to eat. A seat knows where you sit, where the plates go and how the server gets there.
 * The dishes are the ones listed for Hillstone in San Francisco on SinglePlatform and AllMenus.
 * Those listings have no dates and don't agree on prices, so the menu here shows none.
 */
export interface Seat {
  at: Point;
  /** The way you face, anticlockwise from east. */
  turn: number;
  /** How much higher than a normal chair the seat is. */
  up: number;
  /** Height of the table top. */
  top: number;
  /** Where dishes go, best place first. */
  spots: Point[];
  drink: Point;
  /** Height of the floor above the sea, for seats outdoors. */
  base?: number;
  /** Where the server comes from, and where they stop. */
  server: [Point, Point];
}
export interface Dish {
  id: string;
  name: string;
  about: string;
  course: string;
  /** What you think of it. */
  taste: string;
  drink?: boolean;
  /** The plate or glass, which stays. */
  dish: () => THREE.BufferGeometry[];
  /** What's on it, in the order it was put there. You eat from the end. */
  food: () => THREE.BufferGeometry[];
}
type Geo = THREE.BufferGeometry;

// Plates face +x, away from you. Everything is in metres and stands on the table.
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, turn = 0, shine = 0.1) => piece(new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y, z), { color, shine });
const tube = (r: number, h: number, x: number, y: number, z: number, color: string, r2 = r, shine = 0.2) => piece(new THREE.CylinderGeometry(r2, r, h, 32).translate(x, y, z), { color, shine });
const lump = (r: number, x: number, y: number, z: number, color: string, flat = 1, shine = 0.1) => piece(new THREE.IcosahedronGeometry(r, 1).scale(1, flat, 1).translate(x, y, z), { color, shine });
const plate = (r = 0.135) => [tube(r * 0.6, 0.008, 0, 0.004, 0, '#efece4'), tube(r * 0.72, 0.01, 0, 0.011, 0, '#f7f5ef', r, 0.55)];
const FOOD = 0.017;
const ramekin = (x: number, z: number, sauce: string) => [tube(0.024, 0.032, x, FOOD + 0.016, z, '#f7f5ef', 0.031, 0.5), tube(0.027, 0.003, x, FOOD + 0.031, z, sauce, 0.027, 0.7)];
/** Points scattered over a heap, lowest first. */
const heap = (n: number, r: number, tall: number, seed = 0) => Array.from({ length: n }, (_, i) => {
  const t = i / n;
  const a = i * 2.4 + seed;
  const out = r * Math.sqrt(hash(i * 1.7 + seed)) * (1 - t * 0.7);
  return { x: Math.cos(a) * out, y: FOOD + 0.006 + t * tall, z: Math.sin(a) * out, turn: hash(i * 3.1 + seed) * Math.PI, k: hash(i * 5.3 + seed) };
});
const fries = (n: number, x: number, z: number, r = 0.05, tall = 0.045) => heap(n, r, tall, x * 9).map((p) => piece(new THREE.BoxGeometry(0.066 + p.k * 0.02, 0.007, 0.007).rotateZ((p.k - 0.5) * 0.7).rotateY(p.turn).translate(x + p.x, p.y, z + p.z), { color: p.k < 0.5 ? '#e0a94a' : '#c98d34', shine: 0.2 }));
const slaw = (x: number, z: number) => heap(46, 0.032, 0.026, 3).map((p) => box(0.026, 0.003, 0.004, x + p.x, p.y, z + p.z, p.k < 0.14 ? '#d9803a' : p.k < 0.3 ? '#8aa05a' : '#ece7cf', p.turn));
const leaves = (n: number, r: number, tall: number, colors: string[]) => heap(n, r, tall, 7).map((p) => piece(new THREE.SphereGeometry(0.021 + p.k * 0.01, 6, 4).scale(1, 0.16, 0.62).rotateZ((p.k - 0.5) * 1.5).rotateY(p.turn * 2).translate(p.x, p.y, p.z), { color: colors[Math.floor(p.k * colors.length)], shine: 0.25 }));

/** One quarter of a round layer, solid all the way through. */
function quarter(k: number, r: number, h: number, y: number, color: string, shine = 0.1): Geo {
  const s = new THREE.Shape();
  s.moveTo(0, 0).absarc(0, 0, r, 0, Math.PI / 2, false).lineTo(0, 0);
  return piece(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 8 }).rotateX(-Math.PI / 2).rotateY((k * Math.PI) / 2).translate(0, y, 0), { color, shine });
}
/** A round bun with layers in it, eaten a quarter at a time. */
function stack(layers: [r: number, h: number, color: string, shine?: number][]): Geo[] {
  // The top of the bun, with crumb showing where it's been bitten.
  const top = (k: number, y: number) => {
    const [r, h] = [0.053, 0.036];
    const s = new THREE.Shape();
    s.moveTo(0, 0).lineTo(r, 0).absellipse(0, 0, r, h, 0, Math.PI / 2, false).lineTo(0, 0);
    const cut = () => new THREE.ShapeGeometry(s, 10);
    const back = () => cut().scale(-1, 1, 1).rotateY(Math.PI);
    const seeds = Array.from({ length: 9 }, (_, i) => {
      const [a, b] = [(hash(i + k * 9) * 0.9 + 0.05) * Math.PI * 0.5, 0.35 + hash(i * 3 + k) * 0.95];
      return piece(new THREE.SphereGeometry(0.0021, 6, 4).translate(r * Math.cos(a) * Math.cos(b), h * Math.sin(b), -r * Math.sin(a) * Math.cos(b)), { color: '#f0dfb4' });
    });
    return merge([
      piece(new THREE.SphereGeometry(1, 10, 10, Math.PI, Math.PI / 2, 0, Math.PI / 2).scale(r, h, r), { color: '#b8692a', shine: 0.55 }),
      ...[0, Math.PI / 2].flatMap((a) => [cut(), back()].map((g) => piece(g.rotateY(a), { color: '#ecd3a0' }))), ...seeds,
    ]).rotateY((k * Math.PI) / 2).translate(0, y, 0);
  };
  return Array.from({ length: 4 }, (_, k) => {
    let y = FOOD;
    const all: Geo[] = [];
    const add = (r: number, h: number, color: string, shine = 0.1) => {
      all.push(quarter(k, r, h, y, color, shine));
      y += h;
    };
    add(0.05, 0.004, '#b9702f');
    add(0.051, 0.012, '#d99a52');
    for (const l of layers) add(...l);
    all.push(top(k, y));
    return merge(all);
  });
}
/** A cut of meat with a rounded edge and marks from the grill. */
const steak = (rx: number, rz: number, h: number, color: string, lines = true) => Array.from({ length: 6 }, (_, i) => {
  const x = -rx + ((i + 0.5) / 6) * rx * 2;
  const wide = rz * Math.sqrt(1 - (x / rx) ** 2 * 0.75);
  return merge([piece(new THREE.CapsuleGeometry(h / 2, wide * 2, 4, 10).rotateX(Math.PI / 2).scale((rx * 2) / 6 / h + 0.12, 1, 1).translate(x, FOOD + h / 2, 0), { color, shine: 0.45 }), ...(lines ? [box(0.005, 0.002, wide * 1.7, x, FOOD + h, 0, '#1c0d08', 0.35)] : [])]);
});
/** A long roll in two halves, filled with thin beef, cut into slices you eat one by one. */
function dip(): Geo[] {
  const crust = (r: number) => {
    const s = new THREE.Shape();
    s.moveTo(-r, 0).bezierCurveTo(-r, r * 1.05, r, r * 1.05, r, 0).lineTo(-r, 0);
    return s;
  };
  return [-1, 1].flatMap((half) => Array.from({ length: 5 }, (_, i) => {
    const end = i === (half < 0 ? 0 : 4) ? 0.86 : 1;
    const z = half * 0.042 + (i - 2) * 0.0145;
    const at = (g: Geo) => g.rotateY(0.14 * half).translate(-0.018 + half * 0.012, 0, z);
    return merge([
      at(piece(new THREE.BoxGeometry(0.068 * end, 0.013, 0.0148).translate(0, FOOD + 0.0065, 0), { color: '#d8a261' })),
      // Beef folded over itself, a little pink.
      ...Array.from({ length: 5 }, (_, k) => at(piece(new THREE.BoxGeometry((0.066 + hash(i * 7 + k * 3 + half) * 0.012) * end, 0.0052, 0.0148).translate((hash(i + k * 5) - 0.5) * 0.008, FOOD + 0.0155 + k * 0.005, 0), { color: ['#7a4030', '#8f4a3c', '#6a3426', '#a3594a'][Math.floor(hash(i * 3 + k * 11 + half) * 4)], shine: 0.35 }))),
      at(piece(new THREE.ExtrudeGeometry(crust(0.036 * end), { depth: 0.0148, bevelEnabled: false, curveSegments: 8 }).translate(0, FOOD + 0.039, -0.0074), { color: '#bd7a35', shine: 0.35 })),
    ]);
  }));
}
/** Half an artichoke from the grill, cut side up. */
const artichoke = (x: number, z: number, turn: number) => {
  const at = (g: Geo) => g.rotateY(turn).translate(x, 0, z);
  return [
    at(merge([piece(new THREE.CapsuleGeometry(0.009, 0.045, 3, 8).rotateZ(Math.PI / 2).translate(-0.05, FOOD + 0.012, 0), { color: '#8c9a55' }), piece(new THREE.SphereGeometry(0.026, 12, 8).scale(1.2, 0.5, 1).translate(-0.012, FOOD + 0.014, 0), { color: '#c9c98a', shine: 0.3 })])),
    // Leaves fan out from the heart, charred at the tips.
    ...[0, 1, 2].flatMap((ring) => Array.from({ length: 7 }, (_, i) => {
      const a = ((i - 3) / 3) * (1.05 - ring * 0.18);
      const out = 0.03 + ring * 0.014;
      const leaf = (r: number, d: number, color: string) => piece(new THREE.SphereGeometry(r, 8, 5).scale(1.7, 0.3, 0.75).rotateZ(0.2 + ring * 0.12).translate(d, FOOD + 0.01 + ring * 0.004, 0).rotateY(a), { color, shine: 0.3 });
      return at(merge([leaf(0.0155, out, ['#7f8f3e', '#93a04c', '#6c7c34'][(i + ring) % 3]), leaf(0.0075, out + 0.02, '#33290f')]));
    })),
  ];
};
const rim = (r: number, y: number) => piece(new THREE.TorusGeometry(r, 0.0011, 6, 32).rotateX(Math.PI / 2).translate(0, y, 0), { color: '#e4eef0', shine: 0.9 });
const wine = (color: string): Pick<Dish, 'dish' | 'food'> => ({
  dish: () => [tube(0.032, 0.004, 0, 0.002, 0, '#e4eef0', 0.032, 0.9), tube(0.0035, 0.08, 0, 0.043, 0, '#e4eef0', 0.0035, 0.9), rim(0.031, 0.168)],
  food: () => Array.from({ length: 5 }, (_, i) => tube([0.014, 0.026, 0.033, 0.036, 0.037, 0.0365, 0.036, 0.035][i], 0.0085, 0, 0.088 + i * 0.0085, 0, color, [0.026, 0.033, 0.036, 0.037, 0.0365, 0.036, 0.035, 0.034][i], 0.85)),
});
const potato = () => [merge([lump(0.045, 0, FOOD + 0.022, 0, '#f0e2b4', 0.6), lump(0.03, 0.012, FOOD + 0.042, 0.004, '#f3e7bf', 0.6)]), merge([box(0.016, 0.007, 0.016, 0.004, FOOD + 0.062, 0, '#f4cf58', 0.5, 0.5)])];

export const COURSES = ['To start', 'Salads', 'Burgers and sandwiches', 'Mains', 'Sides', 'To drink'];
export const MENU: Dish[] = [
  { id: 'artichoke', course: 'To start', name: 'Grilled Artichokes', about: 'Halves from the grill, with rémoulade', taste: 'Smoky at the tips, soft at the heart. You drag each leaf through the rémoulade.', dish: () => [...plate(0.14), ...ramekin(0.0, 0, '#ecd9a4')], food: () => [...artichoke(-0.02, 0.066, 0.25), ...artichoke(-0.02, -0.066, -0.25)] },
  { id: 'spinach', course: 'To start', name: 'Spinach & Artichoke Dip', about: 'Salsa, sour cream and warm tortilla chips', taste: 'Hot, creamy, and gone sooner than you meant.', dish: () => [...plate(0.14), tube(0.036, 0.034, 0.045, FOOD + 0.017, 0, '#3a2c24', 0.048, 0.4), tube(0.044, 0.004, 0.045, FOOD + 0.032, 0, '#c9cc95', 0.044, 0.3), ...ramekin(0.03, 0.08, '#b8321f'), ...ramekin(0.03, -0.08, '#f8f6f0')], food: () => heap(26, 0.055, 0.045, 2).map((p) => piece(new THREE.CylinderGeometry(0.03, 0.03, 0.0025, 3).rotateZ((p.k - 0.5) * 1.1).rotateY(p.turn * 2).translate(p.x - 0.055, p.y, p.z), { color: p.k < 0.5 ? '#e2b458' : '#d3a043' })) },
  { id: 'salmon', course: 'To start', name: 'House-Smoked Salmon', about: 'With toast and the chef’s dressing', taste: 'It falls apart before the fork gets there.', dish: () => [...plate(), ...ramekin(0.075, 0.03, '#f1ead2')], food: () => [...[-0.07, -0.045, -0.02].map((z) => box(0.05, 0.008, 0.04, 0.05, FOOD + 0.012 + z * 0.1, z - 0.03, '#c98f4c', 0.3)), ...Array.from({ length: 6 }, (_, i) => lump(0.024, -0.05 + (i % 2) * 0.022, FOOD + 0.011, -0.05 + i * 0.02, i % 2 ? '#e5805a' : '#d96e4a', 0.5, 0.4))] },
  { id: 'caesar', course: 'Salads', name: 'Caesar Salad', about: 'Croutons and grated Reggiano', taste: 'Cold, sharp and crunchy.', dish: () => plate(0.14), food: () => [...leaves(70, 0.085, 0.045, ['#9dbb5a', '#c2d38a', '#7fa246']), ...heap(12, 0.06, 0.008, 5).map((p) => box(0.014, 0.013, 0.014, p.x, p.y + 0.045, p.z, '#c98f4c', p.turn)), ...heap(26, 0.06, 0.006, 9).map((p) => box(0.014, 0.002, 0.003, p.x, p.y + 0.052, p.z, '#f5edcf', p.turn))] },
  { id: 'kale', course: 'Salads', name: 'Emerald Kale Salad', about: 'Roasted peanut dressing', taste: 'You finish a whole plate of kale and don’t mind at all.', dish: () => plate(), food: () => [...leaves(90, 0.08, 0.055, ['#2f6a35', '#3f8443', '#24552b']), ...heap(22, 0.055, 0.006, 4).map((p) => lump(0.005, p.x, p.y + 0.055, p.z, '#c79b5c'))] },
  { id: 'dip', course: 'Burgers and sandwiches', name: 'Famous French Dip', about: 'Thin-sliced roast prime rib on a house-made roll, with au jus', taste: 'You dip the end in the jus and hold it there a second. That’s the one.', dish: () => [...plate(0.14), ...ramekin(0.082, 0, '#3a1a0c')], food: dip },
  { id: 'chicken', course: 'Burgers and sandwiches', name: 'Crispy Chicken Sandwich', about: 'Buttermilk fried chicken, baby Swiss, spicy slaw and tomato', taste: 'It crunches loudly enough to turn a head at the next booth.', dish: () => plate(), food: () => stack([[0.05, 0.005, '#c8402c', 0.4], [0.061, 0.009, '#b9752c', 0.35], [0.064, 0.011, '#c98638', 0.35], [0.058, 0.004, '#f2dd96', 0.4], [0.057, 0.008, '#dfe0b4'], [0.053, 0.004, '#e2935a']]) },
  { id: 'burger', course: 'Burgers and sandwiches', name: 'Hillstone Cheeseburger', about: 'Melted cheddar, lettuce, tomato, onion and pickles', taste: 'Messy in the right way. You need both napkins.', dish: () => plate(), food: () => stack([[0.054, 0.004, '#7fa246'], [0.055, 0.02, '#4a2616', 0.3], [0.058, 0.004, '#e8a02c', 0.4], [0.05, 0.005, '#c8402c', 0.4], [0.045, 0.003, '#efe6ea'], [0.056, 0.004, '#8fb24e']]) },
  { id: 'veggie', course: 'Burgers and sandwiches', name: 'Veggie Burger', about: 'Made in house, with a sweet soy glaze and melted jack', taste: 'Sweet, smoky, and nobody at the table feels sorry for you.', dish: () => plate(), food: () => stack([[0.054, 0.004, '#7fa246'], [0.055, 0.019, '#5a2f24', 0.6], [0.058, 0.004, '#f1e3b0', 0.4], [0.05, 0.005, '#c8402c', 0.4]]) },
  { id: 'ribs', course: 'Mains', name: 'Barbecue Pork Ribs', about: 'With fries and coleslaw', taste: 'The bone comes away clean. You stop trying to stay tidy.', dish: () => plate(0.145), food: () => [...slaw(-0.075, 0.055), ...fries(34, -0.062, -0.052, 0.042, 0.035), ...Array.from({ length: 7 }, (_, i) => merge([piece(new THREE.CapsuleGeometry(0.0125, 0.075, 4, 8).rotateZ(Math.PI / 2 - 0.08).translate(0.045, FOOD + 0.015, -0.072 + i * 0.024), { color: i % 2 ? '#5a1d0d' : '#6b2410', shine: 0.75 }), piece(new THREE.CapsuleGeometry(0.004, 0.012, 3, 6).rotateZ(Math.PI / 2).translate(-0.012, FOOD + 0.014, -0.072 + i * 0.024), { color: '#eadfc6' })]))] },
  { id: 'ribeye', course: 'Mains', name: 'Hawaiian Rib-Eye', about: 'Pineapple, soy and ginger marinade', taste: 'Sweet at the edge, pink in the middle.', dish: () => plate(0.145), food: () => steak(0.085, 0.045, 0.024, '#4a2012') },
  { id: 'rotisserie', course: 'Mains', name: 'Rotisserie Chicken', about: 'With crushed herbs', taste: 'The skin alone was worth sitting down for.', dish: () => plate(0.14), food: () => [...[[-0.03, 0.045, 0.036], [0.02, 0.05, 0.028], [-0.01, -0.02, 0.046]].map(([x, z, r]) => lump(r, x, FOOD + r * 0.62, z, '#a85a22', 0.7, 0.6)), merge([piece(new THREE.CapsuleGeometry(0.017, 0.05, 4, 10).rotateZ(1.3).rotateY(0.7).translate(0.05, FOOD + 0.024, -0.05), { color: '#b4642a', shine: 0.6 }), lump(0.008, 0.083, FOOD + 0.034, -0.078, '#efe4cc')]), ...heap(24, 0.06, 0.004, 6).map((p) => box(0.006, 0.0015, 0.003, p.x, FOOD + 0.052 - Math.hypot(p.x, p.z) * 0.35, p.z, '#4f7a35', p.turn))] },
  { id: 'prime', course: 'Mains', name: 'Roasted Prime Rib', about: 'On the bone, with a loaded baked potato', taste: 'It hangs over the edge of the plate. So does your evening.', dish: () => plate(0.15), food: () => [merge([lump(0.03, -0.075, FOOD + 0.018, 0.06, '#8a6136', 0.7), lump(0.018, -0.075, FOOD + 0.034, 0.06, '#f6f1e2', 0.6), ...heap(8, 0.014, 0.002, 1).map((p) => box(0.004, 0.003, 0.002, p.x - 0.075, FOOD + 0.045, p.z + 0.06, '#4f8a3a', p.turn))]), ...steak(0.09, 0.055, 0.03, '#8a3a2c', false).map((g) => g.translate(0.02, 0, -0.025))] },
  { id: 'fries', course: 'Sides', name: 'Hand-Cut Fries', about: 'Cut here', taste: 'You were going to share these.', dish: () => plate(0.1), food: () => fries(70, 0, 0, 0.055, 0.06) },
  { id: 'slaw', course: 'Sides', name: 'Coleslaw', about: 'Creamy', taste: 'Cool and crisp next to everything hot.', dish: () => plate(0.09), food: () => [...slaw(0, 0), ...slaw(0.012, 0.012).map((g) => g.translate(0, 0.012, 0))] },
  { id: 'mash', course: 'Sides', name: 'Mashed Potatoes', about: 'With butter', taste: 'Exactly what mashed potatoes should be.', dish: () => plate(0.09), food: potato },
  { id: 'red', course: 'To drink', name: 'Red wine', about: 'A California cabernet', taste: 'Dark fruit, and the trio starts another slow one.', drink: true, ...wine('#4a0d18') },
  { id: 'white', course: 'To drink', name: 'White wine', about: 'A California chardonnay', taste: 'Cold and golden.', drink: true, ...wine('#e6d28a') },
  { id: 'water', course: 'To drink', name: 'Ice water', about: 'Free, and they keep it full', taste: 'Someone tops it up before you notice.', drink: true, dish: () => [tube(0.03, 0.004, 0, 0.002, 0, '#dfeaee', 0.03, 0.9), rim(0.036, 0.135)], food: () => Array.from({ length: 6 }, (_, i) => merge([tube(0.03 + i * 0.0009, 0.017, 0, 0.013 + i * 0.017, 0, '#b9d3dc', 0.031 + i * 0.0009, 0.9), ...(i === 5 ? [box(0.018, 0.012, 0.018, 0.008, 0.112, 0.004, '#eef6f8', 0.4, 0.9), box(0.016, 0.012, 0.016, -0.012, 0.111, -0.008, '#e6f1f5', 1, 0.9)] : [])])) },
];
export const dishOf = (id: string) => MENU.find((d) => d.id === id)!;
export const BITES = 4;
/** A dish with some of it eaten, as one shape. */
export function served(d: Dish, bites = 0): Geo {
  const food = d.food();
  return merge([...d.dish(), ...food.slice(0, Math.ceil((food.length * (BITES - bites)) / BITES))]);
}

/** Seconds between ordering and the food arriving, and for the server to walk over. */
const COOK = 6;
const WALK = 2.6;
/** What you've ordered at one seat, from the kitchen to the last bite. */
export class Meal {
  object = new THREE.Group();
  plates: { dish: Dish; bites: number; mesh: THREE.Mesh }[] = [];
  private coming: Dish[] = [];
  private clock = 0;
  private put = false;
  private seat: Seat;
  private material: THREE.Material;
  private server: THREE.Mesh & { geometry: THREE.BufferGeometry };
  onServed: (dishes: Dish[]) => void = () => {};

  /** `server` is a standing figure that faces +x, with a `stride` to walk by. */
  constructor(seat: Seat, material: THREE.Material, server: THREE.Mesh) {
    [this.seat, this.material, this.server] = [seat, material, server];
    server.visible = false;
    this.object.add(server);
  }
  get waiting() {
    return this.coming.length > 0 && !this.put;
  }
  order(dishes: Dish[]) {
    this.clear();
    [this.coming, this.clock, this.put] = [dishes, 0, false];
  }
  /** Eats a little, from whatever isn't finished yet. */
  bite(): { dish: Dish; done: boolean; allDone: boolean } | null {
    const p = this.plates.find((x) => x.bites < BITES);
    if (!p) return null;
    p.bites++;
    p.mesh.geometry.dispose();
    p.mesh.geometry = served(p.dish, p.bites);
    return { dish: p.dish, done: p.bites === BITES, allDone: this.plates.every((x) => x.bites === BITES) };
  }
  get left() {
    return this.plates.some((p) => p.bites < BITES);
  }
  update(dt: number) {
    if (!this.coming.length) return;
    this.clock += dt;
    const t = this.clock - COOK;
    const { server, seat } = this;
    server.visible = t > 0;
    if (t <= 0) return;
    const [from, to] = seat.server;
    const near = Math.min(1, t / WALK, Math.max(0, (WALK * 2 + 0.8 - t) / WALK));
    const away = t > WALK + 0.8;
    server.position.set(from[0] + (to[0] - from[0]) * near, 0.01, -(from[1] + (to[1] - from[1]) * near));
    server.rotation.y = Math.atan2(to[1] - from[1], to[0] - from[0]) + (away ? Math.PI : 0);
    const stride = server.geometry.getAttribute('stride') as THREE.BufferAttribute;
    stride.setX(0, near < 1 ? t * 1.4 : 0);
    stride.needsUpdate = true;
    if (!this.put && t > WALK) this.lay();
    if (t > WALK * 2 + 0.8) {
      this.coming = [];
      server.visible = false;
    }
  }
  private lay() {
    this.put = true;
    let [plates, glasses] = [0, 0];
    const { seat } = this;
    for (const dish of this.coming) {
      const mesh = new THREE.Mesh(served(dish), this.material);
      const n = dish.drink ? glasses++ : plates++;
      const [e, u] = dish.drink ? seat.drink : seat.spots[n % seat.spots.length];
      mesh.position.set(e, seat.top + 0.002, -u);
      mesh.rotation.y = seat.turn;
      mesh.receiveShadow = true;
      this.object.add(mesh);
      this.plates.push({ dish, bites: 0, mesh });
    }
    this.onServed(this.coming);
  }
  private clear() {
    for (const p of this.plates) {
      p.mesh.geometry.dispose();
      p.mesh.removeFromParent();
    }
    this.plates = [];
  }
  dispose() {
    this.clear();
    this.server.geometry.dispose();
    this.object.removeFromParent();
  }
}
