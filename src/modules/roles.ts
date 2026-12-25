import type { Figure } from './figures.ts';
import { hash } from '../sim/movers.ts';

/** The people who keep a city going. Add one here and it can appear on the street, in a building or in your phone. */
export interface Role {
  id: string;
  /** How they introduce themselves. */
  title: string;
  figure: Figure;
  /** A real name, for someone in particular. Everyone else gets a made-up one. */
  name?: string;
  /** From 0, dark, to 1, light. Left out, it varies. */
  skin?: number;
  /** An older face, with a hearing aid in each ear. */
  hearingAid?: boolean;
  /** Colour of the top. */
  coat: string;
  /** What they say when you stop to talk. */
  lines: string[];
  /** A mission they can offer, by its job id. */
  job?: string;
}
const role = (id: string, title: string, coat: string, figure: Partial<Figure>, lines: string[], job?: string): Role => ({ id, title, coat, lines, job, figure: { hair: 'short', top: 'tee', hairColor: '#2a1d15', broad: 1, ...figure } });

export const ROLES: Record<string, Role> = Object.fromEntries([
  role('officer', 'police officer', '#17233f', { hair: 'peaked', hairColor: '#141c33', top: 'jacket', over: 'badge', broad: 1.08, shoes: '#111214' }, ['Afternoon. Everything all right?', 'Mostly directions today. That’s a good day.', 'We’re short of a patrol car on this side of town.'], 'police'),
  role('firefighter', 'firefighter', '#b89a5e', { hair: 'helmet', hairColor: '#191a1c', top: 'coat', over: 'stripes', broad: 1.1 }, ['We’ve just checked every hose on the engine.', 'The hills are what make this city hard to drive an engine in.', 'Want to see what an alarm feels like?'], 'fire'),
  role('medic', 'paramedic', '#1f3f6b', { hair: 'bun', hairColor: '#31221a', top: 'jacket', over: 'badge', broad: 0.96, soft: true, shoes: '#17181b' }, ['Quiet shift so far. Don’t say that out loud.', 'If you see someone fall, stay with them. It helps more than you’d think.'], 'medic'),
  role('worker', 'city worker', '#3a4a5c', { hair: 'hardhat', hairColor: '#f2c21b', top: 'tee', over: 'vest', broad: 1.1 }, ['Mind the cones. The paint’s still wet.', 'There are pipes under here from before the 1906 earthquake.', 'We’ll be out of your way by four.'], 'repair'),
  role('builder', 'builder', '#47525c', { hair: 'hardhat', hairColor: '#f4f4f2', top: 'hoodie', over: 'vest', broad: 1.06 }, ['You should see the view from up there.', 'Everything here gets bolted down twice. Earthquakes.'], 'repair'),
  role('waiter', 'waiter', '#1d1e22', { hair: 'short', top: 'tee', over: 'apron', shoes: '#1a1a1c' }, ['Table for one? Sit anywhere you like.', 'The kitchen’s busy, but it’s worth the wait.'], 'courier'),
  role('chef', 'chef', '#f5f4f0', { hair: 'toque', top: 'jacket', over: 'apron', broad: 1.06, heavy: 0.6, beard: true, shoes: '#1a1a1c' }, ['I buy from the farmers at the Ferry Building.', 'Can you take a few orders out for me? My rider’s off sick.'], 'courier'),
  role('clerk', 'shop assistant', '#54616e', { hair: 'long', hairColor: '#20160f', top: 'tee', broad: 0.92, soft: true }, ['Let me know if you need a size.', 'Take your time. Have a look around.']),
  role('host', 'receptionist', '#26303c', { hair: 'bun', hairColor: '#4b3222', top: 'suit', broad: 0.94, soft: true, shoes: '#141214' }, ['Welcome. The lift and the stairs are in the middle.', 'The higher you go, the better it gets.']),
  role('office', 'office worker', '#5c6b7d', { hair: 'short', top: 'suit', glasses: true, shoes: '#17130f' }, ['I came down for air. Then I have to go back up.', 'My desk faces the bay. I get nothing done.']),
  role('diner', 'diner', '#8c4a3e', { hair: 'curly', hairColor: '#1a1310', top: 'tee' }, ['Get the thing everyone else is having.', 'I walk here from North Beach every week.']),
  role('guest', 'visitor', '#3f6b5c', { hair: 'long', hairColor: '#7a5230', top: 'hoodie', broad: 0.93, soft: true }, ['Nobody told me to pack for the fog.', 'I’ve counted eleven hills so far.'], 'tour'),
  role('elder', 'neighbour', '#6f6256', { hair: 'short', hairColor: '#d8d6d1', top: 'jacket', glasses: true, cane: true, old: true, broad: 0.96, shoes: '#4a3a2c' }, ['I’ve lived on this street for fifty-one years.', 'They want to change the block again. Somebody should listen to both sides.'], 'council'),
  role('musician', 'musician', '#2f2a3d', { hair: 'beanie', hairColor: '#8a3b2a', top: 'hoodie' }, ['This one’s about the fog.', 'The echo by the water does half the work.']),
  role('courier', 'courier', '#1f8a6b', { hair: 'cap', hairColor: '#1f8a6b', top: 'tank', legs: 'shorts', bag: true }, ['Flat street, then a wall. That’s cycling here.', 'I’ll race you down.'], 'race'),
  role('skipper', 'boat skipper', '#dfe3e6', { hair: 'cap', hairColor: '#22314a', top: 'jacket', beard: true, heavy: 0.4 }, ['There’s a gap in the wind behind the island.', 'Keep well clear of the ferries.'], 'rescue'),
  { ...role('steven', 'regular', '#5d7391', { hairColor: '#efede8', top: 'jacket', old: true, shoes: '#3b2a20' }, ['They call me Mr. Burlingame, but Hillstone restaurant is my favorite. I love the French Dip Sandwiches.']), name: 'Steven Taylor', skin: 1, hearingAid: true },
].map((r) => [r.id, r]));

const FIRST = ['Maya', 'Leo', 'Ana', 'Wei', 'Priya', 'Sam', 'Rosa', 'Kenji', 'Nadia', 'Theo', 'Linh', 'Omar', 'Grace', 'Mateo', 'Ines', 'Jun', 'Ruth', 'Malik', 'Elena', 'Kofi', 'Mei', 'Diego', 'Hana', 'Eli', 'Zara', 'Tomas', 'Amara', 'Nikhil', 'Bea', 'Carlos'];
const LAST = ['Chen', 'Rivera', 'Okafor', 'Kim', 'Rossi', 'Patel', 'Nguyen', 'Haddad', 'Silva', 'Tanaka', 'Moreau', 'Santos', 'Wong', 'Garcia', 'Ali', 'Novak', 'Reyes', 'Lam', 'Costa', 'Singh'];

/** A made-up person, the same one every time for the same seed. Their number uses digits kept aside for fiction. */
export function person(seed: number, role?: Role): { name: string; number: string } {
  const pick = (list: string[], k: number) => list[Math.floor(hash(seed * 1.37 + k) * list.length)];
  return { name: role?.name ?? `${pick(FIRST, 1)} ${pick(LAST, 2)}`, number: `415-555-01${String(Math.floor(hash(seed * 2.71 + 3) * 100)).padStart(2, '0')}` };
}
export const lineOf = (r: Role, k: number) => r.lines[k % r.lines.length];
