import type { Details, Features, Place, Point } from '../geo/types.ts';
import type { Mission, Step } from './mission.ts';
import { PLAZAS } from './spots.ts';
import { lengthOf, type Streets } from './streets.ts';

/** What jobs are made from. Everything comes from the place's own data, so they work in any city. */
export interface Town {
  place: Place;
  features: Features;
  details: Details | null;
  streets: Streets;
  ground(east: number, north: number): number;
  afloat(east: number, north: number): boolean;
  here: Point;
}
export interface Job {
  id: string;
  name: string;
  about: string;
  /** The only places it makes sense in. */
  only?: string | string[];
  make(town: Town): Mission | null;
}

const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

interface Stand {
  name: string;
  kind: string;
  at: Point;
}
/** Spots on the kerb outside named shops. */
function stands(t: Town): Stand[] {
  return (t.details?.shops ?? []).map((s) => {
    const door: Point = [s.at[0] + Math.sin((s.turn * Math.PI) / 180) * 4, s.at[1] + Math.cos((s.turn * Math.PI) / 180) * 4];
    const kerb = t.streets.nodes[t.streets.nearest(door)];
    return { name: s.name, kind: s.kind, at: kerb && apart(kerb, door) < 14 ? kerb : door };
  });
}
function between(t: Town, from: Point, near: number, far: number, kind?: RegExp): Stand | null {
  const all = stands(t).filter((s) => (!kind || kind.test(s.kind)) && apart(s.at, from) > near && apart(s.at, from) < far);
  return all.length ? pick(all) : null;
}
/** Somewhere on a named street. */
function corner(t: Town, from: Point, near: number, far: number): Stand | null {
  const all = t.features.roads.filter((r) => r.name && r.kind === 'street' && apart(r.points[0], from) > near && apart(r.points[0], from) < far);
  if (!all.length) return null;
  const r = pick(all);
  return { name: r.name!, kind: 'street', at: r.points[Math.floor(r.points.length / 2)] };
}
/** Time enough to get there without racing. */
const allow = (t: Town, a: Point, b: Point, speed: number) => Math.round((lengthOf(t.streets.route(a, b)) / speed + 45) / 5) * 5;
const base = (t: Town) => ({ v: 1, place: t.place.id }) as const;

const CALLS: { what: string; ask: string; options: { label: string; reply: string }[] }[] = [
  {
    what: 'A visitor has lost track of their child',
    ask: 'The parent last saw their son by the shop windows five minutes ago. What do you do first?',
    options: [
      { label: 'Get a description and share it', reply: 'Good call. A shopkeeper two doors down recognised him straight away.' },
      { label: 'Search the block yourself', reply: 'You find him watching the cable cars. It took a while, but he’s safe.' },
      { label: 'Stay with the parent', reply: 'They’re calmer now, and another officer brings the boy back.' },
    ],
  },
  {
    what: 'Two drivers are arguing after a scrape',
    ask: 'Nobody’s hurt, but voices are raised and the lane is blocked. How do you handle it?',
    options: [
      { label: 'Move the cars, then talk', reply: 'Traffic flows again, and with some space between them, both calm down.' },
      { label: 'Hear each side separately', reply: 'Both stories match. It was a mistake, and they swap details.' },
    ],
  },
  {
    what: 'A neighbour is worried about someone who hasn’t answered the door',
    ask: 'The neighbour says she’s 82 and usually out by now. What’s your next step?',
    options: [
      { label: 'Knock and call out', reply: 'She answers. She’d slept in, and she’s glad somebody checked.' },
      { label: 'Ask for a medic to come too', reply: 'She’d had a fall. Because you asked early, help is already on the stairs.' },
    ],
  },
];
const ISSUES = [
  {
    title: 'A street without cars', about: 'closing the street to cars at weekends',
    views: ['A shopkeeper says weekend visitors would double, but worries about deliveries.', 'A resident with a disabled parking badge asks how they’d get home.'],
    votes: [
      { label: 'Close it, with access for residents', reply: 'It passes. Deliveries run before ten, and badge holders keep a lane.' },
      { label: 'Try it for three months', reply: 'It passes as a trial. You’ll all look at the numbers together in the spring.' },
      { label: 'Leave it as it is', reply: 'It’s dropped for now. The petition organisers say they’ll be back.' },
    ],
  },
  {
    title: 'The empty lot', about: 'what to build on an empty lot',
    views: ['A teacher says her school lost its garden and the kids have nowhere to run.', 'A cook who commutes two hours says the city needs homes more than anything.'],
    votes: [
      { label: 'Homes, with a small garden', reply: 'It passes. Forty homes, and a garden the school can use.' },
      { label: 'A park', reply: 'It passes narrowly. The cook thanks you for listening, but isn’t happy.' },
      { label: 'Ask the neighbourhood first', reply: 'You put it to a local vote. It’s slower, and more people turn up than expected.' },
    ],
  },
  {
    title: 'The late bus', about: 'whether to pay for a bus through the night',
    views: ['A nurse says she waits forty minutes alone after her shift.', 'A budget officer says the money would come from repaving streets.'],
    votes: [
      { label: 'Fund the night bus', reply: 'It passes. The first one leaves at 1 AM on Monday, and the potholes wait.' },
      { label: 'Fund it on weekends only', reply: 'It passes as a compromise. The nurse can use it two nights out of five.' },
      { label: 'Fix the streets first', reply: 'Repaving goes ahead. The night bus goes on next year’s list.' },
    ],
  },
];

export const JOBS: Job[] = [
  {
    id: 'taxi', name: 'Taxi driver', about: 'Pick someone up and get them across town',
    make(t) {
      const a = between(t, t.here, 120, 700);
      const b = a && between(t, a.at, 600, 2200);
      if (!a || !b) return null;
      return { ...base(t), title: 'Taxi driver', car: 'taxi', done: 'Fare paid, with a tip for the smooth ride.', steps: [
        { do: 'go', text: `Pick up your passenger outside ${a.name}`, at: a.at, by: 'drive', who: true },
        { do: 'go', text: `Take them to ${b.name}`, at: b.at, by: 'drive', who: true, within: allow(t, a.at, b.at, 8) },
      ] };
    },
  },
  {
    id: 'courier', name: 'Bike courier', about: 'Collect an order and make three deliveries',
    make(t) {
      const a = between(t, t.here, 80, 500, /restaurant|cafe|fast_food/);
      if (!a) return null;
      const steps: Step[] = [{ do: 'go', text: `Collect the order from ${a.name}`, at: a.at, by: 'bike' }];
      let last = a.at;
      for (let i = 0; i < 3; i++) {
        const c = corner(t, last, 180, 650);
        if (!c) return null;
        steps.push({ do: 'go', text: `Delivery ${i + 1} of 3, on ${c.name}`, at: c.at, by: 'bike', within: allow(t, last, c.at, 5), who: true });
        last = c.at;
      }
      return { ...base(t), title: 'Bike courier', done: 'All three delivered, still warm.', steps };
    },
  },
  {
    id: 'police', name: 'Police officer', about: 'Answer a call and help sort it out',
    make(t) {
      const c = corner(t, t.here, 350, 1300);
      if (!c) return null;
      const call = pick(CALLS);
      return { ...base(t), title: 'Police officer', car: 'police', done: 'Call closed. The neighbourhood knows your name now.', steps: [
        { do: 'go', text: `${call.what}. Drive to ${c.name}`, at: c.at, by: 'drive', within: allow(t, t.here, c.at, 10), who: true },
        { do: 'choose', text: call.ask, options: call.options },
      ] };
    },
  },
  {
    id: 'fire', name: 'Firefighter', about: 'An alarm is ringing, and minutes count',
    make(t) {
      const c = corner(t, t.here, 400, 1400);
      if (!c) return null;
      return { ...base(t), title: 'Firefighter', car: 'fire', done: 'Everyone’s out, and everyone’s fine.', steps: [
        { do: 'go', text: `An alarm is ringing on ${c.name}. Get there fast`, at: c.at, by: 'drive', within: allow(t, t.here, c.at, 12), fire: true },
        { do: 'go', text: 'Get out, get close and hold the hose on it', at: [c.at[0] + 0.1, c.at[1]], by: 'walk', stay: 14, fire: true },
        { do: 'choose', text: 'The bins are out, but there’s smoke on the second floor and people on the stairs. What’s first?', options: [
          { label: 'Get everyone out', reply: 'The stairs are clear in under two minutes.' },
          { label: 'Find where the smoke starts', reply: 'It’s a pan left on a stove. You shut it off while your crew clears the stairs.' },
        ] },
      ] };
    },
  },
  {
    id: 'medic', name: 'Paramedic', about: 'Reach a patient, then get them to hospital',
    make(t) {
      const c = corner(t, t.here, 300, 1200);
      const h = t.features.buildings.find((b) => /hospital|medical cent/i.test(b.name ?? ''));
      if (!c || !h) return null;
      const door = t.streets.nodes[t.streets.nearest(h.rings[0][0])];
      return { ...base(t), title: 'Paramedic', car: 'ambulance', done: 'Handed over to the doctors. They’ll be fine.', steps: [
        { do: 'go', text: `Someone has fallen on ${c.name}. Go to them`, at: c.at, by: 'drive', within: allow(t, t.here, c.at, 11), who: true },
        { do: 'choose', text: 'They’re awake but their ankle looks broken. What do you do before moving them?', options: [
          { label: 'Splint the ankle', reply: 'It hurts much less now, and the ride will be easier.' },
          { label: 'Check for other injuries', reply: 'Nothing else is hurt. You splint the ankle and help them in.' },
        ] },
        { do: 'go', text: `Take them to ${h.name}`, at: door, by: 'drive', within: allow(t, c.at, door, 9), who: true },
      ] };
    },
  },
  {
    id: 'council', name: 'City supervisor', about: 'Hear both sides, then cast the deciding vote',
    make(t) {
      const issue = pick(ISSUES);
      const [a, b] = [corner(t, t.here, 60, 450), corner(t, t.here, 200, 700)];
      const hall = t.features.buildings.filter((x) => x.name && /library|city hall|civic|ferry building|community/i.test(x.name)).sort((x, y) => apart(x.rings[0][0], t.here) - apart(y.rings[0][0], t.here))[0];
      if (!a || !b || !hall) return null;
      const next = [{ label: 'Thank them and make a note', reply: 'They’re glad somebody asked.' }, { label: 'Ask what would change their mind', reply: 'They think about it, and give you an honest answer.' }];
      return { ...base(t), title: `City supervisor: ${issue.title.toLowerCase()}`, done: 'That’s how a city gets built: one decision at a time.', steps: [
        { do: 'go', text: `The vote is on ${issue.about}. Meet someone on ${a.name}`, at: a.at, who: true },
        { do: 'choose', text: issue.views[0], options: next },
        { do: 'go', text: `Now hear the other side, on ${b.name}`, at: b.at, who: true },
        { do: 'choose', text: issue.views[1], options: next },
        { do: 'go', text: `The meeting is starting at ${hall.name}`, at: t.streets.nodes[t.streets.nearest(hall.rings[0][0])] },
        { do: 'choose', text: 'It’s a tie, and yours is the last vote.', options: issue.votes },
      ] };
    },
  },
  {
    id: 'tour', name: 'See the sights', about: 'An easy tour of the famous places',
    make(t) {
      // The tallest and best-known named buildings, taken in a sensible order.
      const known = new Map<string, Point>();
      for (const b of [...t.features.buildings].sort((x, y) => y.height - x.height)) {
        if (b.name && !known.has(b.name) && known.size < 40) known.set(b.name, b.rings[0][0]);
      }
      for (const b of t.features.buildings) if (b.name && /ferry building$|coit tower|cathedral|city lights|sentinel building/i.test(b.name)) known.set(b.name, b.rings[0][0]);
      const wanted = [...known].filter(([n]) => /transamerica pyr|ferry building$|coit|cathedral|city lights|sentinel|salesforce tower/i.test(n));
      let list = (wanted.length > 3 ? wanted : [...known]).slice(0, 7);
      if (list.length < 3) return null;
      const steps: Step[] = [];
      let at = t.here;
      while (list.length) {
        list = list.sort((x, y) => apart(x[1], at) - apart(y[1], at));
        const [name, spot] = list.shift()!;
        at = t.streets.nodes[t.streets.nearest(spot)];
        steps.push({ do: 'go', text: `Head to ${name}`, at });
      }
      return { ...base(t), title: 'See the sights', done: 'You’ve seen the lot. The view from up high is even better: try flying.', steps };
    },
  },
  {
    id: 'race', name: 'Hill race', about: 'Ride from the top of the city to the bottom',
    make(t) {
      const high = t.streets.nodes.reduce((best, p) => (t.ground(...p) > t.ground(...best) ? p : best));
      const low = t.streets.nodes.filter((p) => t.ground(...p) < 6 && apart(p, high) > 900 && apart(p, high) < 1700);
      if (!low.length || t.ground(...high) < 25) return null;
      const line = t.streets.route(high, pick(low));
      const gates: Point[] = [];
      let run = 0;
      for (let i = 1; i < line.length; i++) {
        run += apart(line[i], line[i - 1]);
        if (run > 230 || i === line.length - 1) {
          gates.push(line[i]);
          run = 0;
        }
      }
      return { ...base(t), title: 'Hill race', done: 'What a ride down.', steps: [
        { do: 'go', text: 'Get to the start, at the top of the hill', at: line[0], by: 'bike' },
        ...gates.map((at, i): Step => ({ do: 'go', text: i === gates.length - 1 ? 'Sprint for the finish' : `Gate ${i + 1} of ${gates.length}`, at, by: 'bike', within: Math.round(apart(at, i ? gates[i - 1] : line[0]) / 7 + 18) })),
      ] };
    },
  },
  {
    id: 'skate', name: 'Skate session', about: 'Ride to the skate spot and show what you can do', only: Object.keys(PLAZAS),
    make(t) {
      const spot = PLAZAS[t.place.id];
      if (!spot) return null;
      return { ...base(t), title: 'Skate session', car: 'skateboard', done: `That’s how it’s done. ${spot.name} will remember you.`, steps: [
        { do: 'go', text: `Skate to ${spot.name}`, at: spot.middle, by: 'bike' },
        { do: 'skate', text: 'Warm up with a kickflip', land: ['Kickflip'] },
        { do: 'skate', text: 'Ollie onto a ledge and grind it', land: ['50-50 grind', '5-0 grind', 'Boardslide'] },
        { do: 'skate', text: 'Lift the nose and roll a manual', land: ['Manual'] },
        { do: 'skate', text: 'Score 1,500 in one run. Link tricks without stopping, and don’t fall', points: 1500 },
      ] };
    },
  },
  {
    id: 'repair', name: 'City worker', about: 'Three things need fixing before lunch',
    make(t) {
      const tasks = pick([['Fill the pothole', 'Tighten the loose street sign', 'Clear the blocked drain'], ['Repaint the worn crossing', 'Replace the broken streetlight', 'Fix the leaking hydrant']]);
      const steps: Step[] = [];
      let last = t.here;
      for (const task of tasks) {
        const c = corner(t, last, 160, 620);
        if (!c) return null;
        steps.push({ do: 'go', text: `${task} on ${c.name}. Stop there until it’s done`, at: c.at, stay: 8 });
        last = c.at;
      }
      return { ...base(t), title: 'City worker', car: 'pickup', done: 'All three done. Nobody will notice, which is how you know it’s good work.', steps };
    },
  },
  {
    id: 'rescue', name: 'Harbour rescue', about: 'Someone’s in trouble out on the bay',
    make(t) {
      const water = (near: number, far: number, from: Point): Point | null => {
        for (let i = 0; i < 400; i++) {
          const [a, r] = [Math.random() * Math.PI * 2, near + Math.random() * (far - near)];
          const p: Point = [from[0] + Math.cos(a) * r, from[1] + Math.sin(a) * r];
          if (apart(p, [0, 0]) < t.place.radius - 80 && [[0, 0], [40, 0], [-40, 0], [0, 40], [0, -40]].every(([x, y]) => t.afloat(p[0] + x, p[1] + y))) return p;
        }
        return null;
      };
      const a = water(300, 1800, t.here);
      const b = a && water(350, 900, a);
      if (!a || !b) return null;
      return { ...base(t), title: 'Harbour rescue', car: 'speedboat', done: 'Everyone’s back on dry land, wet and grateful.', steps: [
        { do: 'go', text: 'A kayaker has gone over. Get to them fast', at: a, by: 'sail', within: Math.round(apart(a, t.here) / 7 + 90) },
        { do: 'choose', text: 'They’re cold and holding on to the kayak. What do you do?', options: [
          { label: 'Cut the engine and drift in', reply: 'Good. No waves, no propeller. You pull them aboard.' },
          { label: 'Throw a line', reply: 'They catch it on the second try, and you haul them in.' },
        ] },
        { do: 'go', text: 'Their friend drifted off this way. Find them too', at: b, by: 'sail', stay: 3 },
      ] };
    },
  },
  {
    id: 'reporter', name: 'Traffic reporter', about: 'See the morning from a helicopter',
    make(t) {
      const tall = t.features.buildings.filter((b) => b.name && b.height > 60).sort(() => Math.random() - 0.5);
      const stops: Step[] = [];
      let last: Point = t.here;
      for (const b of tall) {
        const at = b.rings[0][0];
        if (apart(at, last) < 350 || stops.length > 3) continue;
        stops.push({ do: 'go', text: `Report from over ${b.name}`, at, by: 'fly', stay: 4 });
        last = at;
      }
      return stops.length < 3 ? null : { ...base(t), title: 'Traffic reporter', car: 'helicopter', done: 'And that’s the city this morning. Back to the studio.', steps: stops };
    },
  },
];
