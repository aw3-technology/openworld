import type * as THREE from 'three';
import { toLatLon, toLocal } from '../geo/geometry.ts';
import type { Details, Features, Place, Point, Road } from '../geo/types.ts';
import type { LandCover } from '../geo/cover.ts';
import { cityId, type Far } from '../modules/beyond.ts';
import { GARAGE, modelOf, wayOf, type Model } from '../modules/garage.ts';
import { Guide } from '../modules/guide.ts';
import { gondola } from '../modules/transitcenter.ts';
import type { ParkedCar } from '../modules/parked.ts';
import { JOBS as GENERAL, type Job } from '../play/jobs.ts';
import { TOUR_JOBS } from '../play/tours.ts';

const JOBS = [...TOUR_JOBS, ...GENERAL];
import { fromLink, readMission, Run, toLink, type Mission, type Step, type Way } from '../play/mission.ts';
import { cityGround, cityRoads, citySpots, cityStreets } from '../play/city-streets.ts';
import { distance as farOff, measure, pointAt, progress, type Turn, turns } from '../play/directions.ts';
import { type By, lengthOf, Streets, type Way as Trip } from '../play/streets.ts';
import { around, climbOf, kindOf, meant, type Places, spoken } from '../play/finding.ts';
import { Combo, TRICKS, type TrickId } from '../play/tricks.ts';
import type { PlaceScene } from '../scene/place.ts';
import type { Travel, Walker } from '../scene/walker.ts';
import { Blaze } from '../modules/blaze.ts';
import { $, button, el, icon, store } from './dom.ts';
import { Chart, drawMarks, gazetteer, Minimap, search, sights, type Found } from './map.ts';
import { phone as makePhone } from './phone.ts';
import { dinner, talkTo } from './dinner.ts';
import { together } from './together.ts';

const GROUPS: [Model['group'], string][] = [['board', 'Boards'], ['bike', 'Bikes'], ['motorcycle', 'Motorcycles'], ['car', 'Cars'], ['service', 'On duty'], ['boat', 'Boats'], ['air', 'Aircraft']];
const WAY: Record<Way, string> = { walk: 'on foot', bike: 'by bike', drive: 'driving', sail: 'by boat', fly: 'flying', ride: 'by transit' };

const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const distance = (m: number) => (m < 950 ? `${Math.max(0, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);

/** Metres a second, on an ordinary trip. */
const PACE: Record<Travel, number> = { walk: 1.5, bike: 5.5, drive: 11, fly: 50, sail: 10 };

interface World {
  world: PlaceScene;
  walker: Walker;
  place: Place;
  features: Features;
  details: Details | null;
  cover: LandCover;
  phone: boolean;
  hint(text: string, ms?: number): void;
  go(travel: Travel): void;
  /** The rest of the city, when this place is part of one. */
  far: Far | null;
  districts: Place[];
  /** Goes anywhere in the city, however far. */
  jump(lat: number, lon: number, look?: number, up?: number): void;
  /** Keeps the travel buttons in step with what you're on. */
  sync(): void;
}

/** Missions, the map, the garage and finding things: everything there is to do. */
/** The picture beside each job. */
const BADGES: Record<string, string> = { taxi: 'taxi', courier: 'bike', fire: 'flame', medic: 'heart', council: 'chat', tour: 'camera', race: 'bike', skate: 'flag', repair: 'fix', rescue: 'sail', reporter: 'fly', 'tour-chinatown': 'map', 'tour-hill': 'map' };

/** Where you've asked to go, which outlives any one district. */
let bound: { city?: string; at: [number, number]; name: string } | null = null;

export function play({ world, walker, place, features, details, cover, phone, hint, go, sync, far, districts, jump }: World) {
  const streets = new Streets(features.roads);
  const guide = new Guide({ ground: world.ground.bind(world), floor: world.floor.bind(world), pavement: world.pavement.bind(world), built: (e, n) => world.solidAt(e, n, world.ground(e, n) + 1.5) !== null, night: world.nightfall }, world.under.bind(world));
  const blaze = new Blaze(world.floor.bind(world));
  world.add(guide, blaze);
  const here = (): Point => [walker.east, walker.north];

  // Read aloud, for anyone who'd rather listen or can't see the screen

  const aloud = $<HTMLInputElement>('aloud');
  aloud.checked = store.get('aloud', false);
  function say(text: string) {
    if (!aloud.checked || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(spoken(text)));
  }
  aloud.addEventListener('change', () => {
    store.set('aloud', aloud.checked);
    if (aloud.checked) say('Directions and places will be read aloud.');
    else window.speechSynthesis?.cancel();
  });
  /** Says where you are and what's near, on screen and aloud. */
  function describe() {
    const { inside } = walker;
    const text = inside ? `You’re inside ${inside.name}, ${inside.floorName(inside.storey)}.` : around({ features, details, here: here(), look: walker.look, ground: world.ground.bind(world) });
    hint(text, Math.max(8000, text.length * 65));
    say(text);
  }
  $('describe').addEventListener('click', describe);

  // The garage

  const garage = $<HTMLSelectElement>('garage');
  for (const [group, label] of GROUPS) {
    const g = el('optgroup', { label });
    for (const m of GARAGE) if (m.group === group) g.append(new Option(m.name, m.id));
    if (g.childElementCount) garage.append(g);
  }
  /** Sets a car down in the nearest lane instead of on the pavement or in the bushes. */
  const ontoStreet = () => {
    if (walker.travel !== 'drive' || walker.hailed) return;
    const spot = streets.lane(here(), walker.look);
    if (!spot || spot.away > 90) return;
    // Along the lane until there's a gap between the parked cars and the traffic.
    for (const d of [0, 6, -6, 12, -12, 20, -20]) {
      const [e, n] = [spot.at[0] + Math.sin(spot.heading) * d, spot.at[1] + Math.cos(spot.heading) * d];
      if (!world.clear(e, n) || world.touching({ east: e, north: n, facing: spot.heading, long: 2.6, wide: 1 }, world.ground(e, n)) > 0) continue;
      return walker.goTo(e, n, spot.heading);
    }
  };
  const take = (id: string) => {
    if (walker.ride) go('walk');
    walker.take(id);
    if (['bike', 'drive'].includes(walker.travel) && !world.clear(...here())) walker.goTo(...here());
    ontoStreet();
    sync();
    const { model } = walker;
    if (model?.flight) hint(phone ? 'Steer with the stick. Go up and down with the arrows.' : `Steer with W A S D. Space takes you up, C brings you down.${model.burners ? ' Hold Shift for the afterburners.' : ''}`, 8000);
    if (model && ['car', 'motorcycle', 'service'].includes(model.group)) hint(phone ? 'Steer with the stick. Push it all the way to go flat out.' : 'Steer with W A S D. Hold Shift to go flat out, and Space for the handbrake.', 7000);
    if (model && model.id !== 'skateboard' && ['board', 'bike'].includes(model.group)) hint(phone ? 'Steer with the stick.' : 'Steer with W A S D. Hold Shift to go faster, and press Space to hop.', 6000);
    if (model?.id === 'skateboard') hint(phone ? 'Tap a trick, or hold Manual. Ollie onto a ledge, rail or bench to grind it.' : 'Space to ollie. K kickflip, L heelflip, O pop shove-it, I 360 flip, U 360 spin. Hold C for a manual. Ollie onto a bench, ledge or rail to grind it.', 14000);
    if (model?.group === 'boat') hint(phone ? 'Steer with the stick.' : 'Steer with W A S D. Hold Shift to go faster.');
  };
  garage.addEventListener('change', () => {
    if (garage.value) take(garage.value);
    else go('walk');
    garage.blur();
  });

  // Skateboard tricks

  const combo = new Combo();
  const tricks = $('tricks');
  tricks.replaceChildren(...(Object.keys(TRICKS) as TrickId[]).map((id) => button(TRICKS[id].name, () => walker.pop(id), 'trick')));
  // Held down for as long as you can balance.
  const lift = button('Manual', () => {}, 'trick');
  lift.addEventListener('pointerdown', () => (walker.lifted = true));
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) lift.addEventListener(type, () => (walker.lifted = false));
  tricks.append(lift);
  walker.skater.onTrick = (name, points) => {
    combo.add(name, points);
    if (run?.skated(name)) showStep();
    const said = combo.names.slice(-4).join(' + ');
    hint(`${combo.names.length > 4 ? '… + ' : ''}${said}. ${combo.points} points.`, 3000);
  };
  walker.skater.onBail = (hit) => {
    const lost = combo.points;
    combo.clear();
    hint(`${hit ? 'You hit something and came off.' : 'You held that too long and lost your balance.'}${lost ? ` There go ${lost} points.` : ''}`, 3000);
  };
  const skate = (dt: number) => {
    const points = combo.update(dt, walker.skater.busy);
    if (!points) return;
    if (run?.skated(points)) showStep();
    const best = store.get('skate', 0);
    if (points <= best) return;
    store.set('skate', points);
    if (best) hint(`That’s your best run yet, with ${points} points.`, 4000);
  };

  let offered: ParkedCar | null = null;
  const takeParked = () => {
    if (!offered) return;
    const { kind, spot } = offered;
    world.parked!.take(offered);
    offered = null;
    walker.goTo(spot.east, spot.north, Math.PI / 2 - (spot.turn ?? 0));
    [walker.east, walker.north] = [spot.east, spot.north];
    walker.take(kind, spot.tint);
    sync();
    hint(phone ? 'Push the stick to drive and steer.' : 'Drive with W and S, steer with A and D. Press E to get out.');
  };
  const getOut = () => {
    const { model } = walker;
    if (!model) return;
    const [e, n, look] = [walker.east, walker.north, walker.look];
    if (wayOf(model) === 'drive') world.parked?.leave(model.id, e, n, Math.PI / 2 - walker.heading, walker.paint);
    go('walk');
    walker.goTo(e - Math.cos(look) * 1.8, n + Math.sin(look) * 1.8, look);
  };

  // Finding your way

  let target: Point | null = null;
  let waypoint: Point | null = null;
  let goal = '';
  let way: Trip | null = null;
  let sums: number[] = [0];
  let steps: Turn[] = [];
  /** The line still ahead of you, for the maps. */
  let route: Point[] = [];
  /** Metres along the way so far, when you strayed from it, and how you were travelling when it was found. */
  let gone = 0;
  let strayed = 0;
  let routedAs = '';
  let drawn = -Infinity;
  /** Every street in the city, once a trip has needed them. */
  let everywhere: Streets | null = null;
  let asked = false;
  /** Loads the rest of the city's streets, then says so. */
  function reachOut(then: () => void) {
    if (!place.city || asked) return;
    asked = true;
    void cityStreets(place.city, place.center).then((all) => {
      asked = !!all;
      everywhere = all;
      if (all) then();
    });
  }
  const gentle = $<HTMLInputElement>('gentle');
  gentle.checked = store.get('gentle', false);
  /** The ground beyond this district, in less detail. */
  const wider = far ? cityGround(far.map, far.numbers, place.center) : undefined;
  /** The best way there on real streets, or null when it needs streets that haven't loaded. */
  function find(to: Point, how: By, facing?: number): Trip | null {
    const local = (p: Point) => Math.hypot(...p) < place.radius - 30;
    if (local(to) && local(here())) {
      const w = streets.way(here(), to, how, facing, gentle.checked && how !== 'drive' ? world.ground.bind(world) : undefined);
      if (w.found) return w;
    }
    return everywhere?.way(here(), to, how, facing, gentle.checked && how !== 'drive' ? wider : undefined) ?? null;
  }
  const board = $('way');
  const by = (): By | null => (walker.travel === 'drive' || walker.travel === 'bike' || walker.travel === 'walk' ? walker.travel : null);
  function aim(to: Point | null, who = false) {
    target = to;
    guide.show(to, who);
    reroute();
  }
  function reroute() {
    const how = by();
    routedAs = walker.travel;
    [gone, strayed, drawn] = [0, 0, -Infinity];
    if (!target) way = null;
    else if (!how) way = { line: [here(), target], names: [''], sides: [0], found: false };
    else {
      way = find(target, how, how === 'walk' ? undefined : walker.heading) ?? { line: [here(), target], names: [''], sides: [0], found: false };
      if (!way.found && !everywhere) reachOut(() => (target && reroute(), sum()));
    }
    sums = way ? measure(way.line) : [0];
    steps = way ? turns(way) : [];
    follow(true);
  }
  /** Keeps up with where you are along the way, and finds a new one if you leave it. */
  function follow(fresh = false) {
    if (!way || !target) {
      board.hidden = true;
      route = [];
      guide.along([], [0]);
      guide.corner(null);
      return;
    }
    if (!fresh && walker.travel !== routedAs) return reroute();
    const total = sums.at(-1)!;
    const quick = Math.abs(walker.speed);
    if (!way.found) {
      // As the crow flies: always from where you are now.
      way.line[0] = here();
      sums = measure(way.line);
      route = way.line;
      guide.along([], [0]);
      guide.corner(null);
      return tell(null, Math.hypot(target[0] - walker.east, target[1] - walker.north));
    }
    const near = progress(way.line, sums, here(), gone, fresh ? 60 : 60 + quick * 4);
    gone = Math.max(gone, near.at);
    const [p, q] = [pointAt(way.line, sums, gone), pointAt(way.line, sums, gone + 8)];
    const behind = walker.travel !== 'walk' && gone < total - 20 && Math.cos(Math.atan2(q[0] - p[0], q[1] - p[1]) - walker.heading) < -0.5;
    const wrong = behind && walker.speed > 5;
    if (near.off > (walker.travel === 'walk' ? 35 : 24) || wrong) strayed += 0.25;
    else strayed = 0;
    if (strayed > 1.2 && !walker.airborne) return reroute();
    const height = walker.floorHeight;
    if (Math.abs(gone - drawn) > 5) {
      drawn = gone;
      const driving = walker.travel === 'drive';
      const { sides } = way;
      const laneAt = (at: number) => {
        const i = sums.findIndex((s) => s > at) - 1;
        return i < 0 ? 0 : sides[i];
      };
      guide.along(way.line, sums, gone, walker.travel === 'walk' ? () => 0 : laneAt, driving ? 15 : 9, height);
    }
    let i = way.line.length - 1;
    while (i > 1 && sums[i - 1] > gone + 0.5) i--;
    route = [p, ...way.line.slice(i)];
    const next = steps.find((t) => t.at > gone + 3) ?? steps.at(-1)!;
    const left = next.at - gone;
    if (next.angle && left < 260) {
      const [a, b] = [pointAt(way.line, sums, next.at - 12), pointAt(way.line, sums, next.at)];
      guide.corner(b, Math.atan2(b[0] - a[0], b[1] - a[1]), next.angle, height);
    } else guide.corner(null);
    tell(behind ? { at: gone, angle: Math.PI, text: 'Turn around when you can' } : next, behind ? 0 : left);
  }
  const [bend, says, rest] = [el('span', { className: 'bend' }), el('b'), el('small')];
  // The district you came from left its own words here.
  board.replaceChildren($('way-stop'), bend, el('div', {}, says, rest));
  let told = '';
  function tell(next: Turn | null, left: number) {
    if (aloud.checked && next && target) {
      // Once when a turn comes up, and again when you're almost on it.
      const close = left < Math.max(18, Math.abs(walker.speed) * 4);
      const key = `${next.text}${close}`;
      if (key !== told && !(next.angle === 0 && close)) say(next.angle === 0 ? `Straight on for ${farOff(left)}` : close || next.angle === Math.PI ? next.text : `In ${farOff(left)}, ${next.text[0].toLowerCase()}${next.text.slice(1)}`);
      told = key;
    }
    // A short walk or a mission's next stop needs no fuss.
    board.hidden = !target || (walker.travel === 'walk' && (sums.at(-1) ?? 0) - gone < 60);
    const text = !next ? `${farOff(left)} away` : !next.angle ? `Straight on for ${farOff(left)}` : next.angle === Math.PI ? next.text : `${left < 25 ? 'Now' : `In ${farOff(left)}`}, ${next.text[0].toLowerCase()}${next.text.slice(1)}`;
    const pace = PACE[walker.travel];
    const remaining = next ? sums.at(-1)! - gone : left;
    const minutes = Math.max(1, Math.round(remaining / Math.max(pace, Math.abs(walker.speed) * 0.7) / 60));
    const more = `${goal ? `${goal}, ` : ''}${next?.angle ? `${farOff(remaining)}, ` : ''}about ${minutes} min`;
    if (says.textContent !== text) says.textContent = text;
    if (rest.textContent !== more) rest.textContent = more;
    const angle = next ? next.angle : Math.atan2(target![0] - walker.east, target![1] - walker.north) - walker.look;
    bend.style.rotate = `${next ? Math.round((angle * 180) / Math.PI / 45) * 45 : Math.round((angle * 180) / Math.PI)}deg`;
  }
  /** Whether you're as close as this way of travelling gets. */
  const there = () => {
    if (!target) return false;
    const away = Math.hypot(walker.east - target[0], walker.north - target[1]);
    if (away < 15) return true;
    return !!way?.found && walker.travel === 'drive' && away < 130 && sums.at(-2)! - gone < 12;
  };

  // Missions

  let run: Run | null = null;
  let replay: () => void = () => {};
  const hud = $('mission');
  const report = (...children: Node[]) => {
    hud.replaceChildren(...children);
    hud.hidden = false;
  };
  const clock = el('p', { className: 'clock' });
  function stop() {
    run = null;
    blaze.show(null);
    hud.hidden = true;
    aim(waypoint);
  }
  function begin(m: Mission, again = () => begin(m)) {
    $<HTMLDialogElement>('missions').close();
    replay = again;
    if (walker.ride) go('walk');
    const first = m.steps[0];
    if (m.car) take(m.car);
    else if (first.do === 'go' && first.by === 'bike' && walker.travel !== 'bike') go('bike');
    if (m.car && walker.travel === 'drive') {
      // Set the car down on the nearest street, pointing the right way along it.
      const to = m.steps.find((s) => s.do === 'go');
      const line = to?.do === 'go' ? streets.route(here(), to.at, 'drive') : [];
      if (line.length > 3) walker.goTo(...line[1], Math.atan2(line[2][0] - line[1][0], line[2][1] - line[1][1]));
    }
    run = new Run(m);
    if (m.by) hint(`${m.title}, by ${m.by}`);
    showStep();
  }
  function showStep(reply?: string) {
    if (!run) return;
    const { step, mission, index, state } = run;
    if (state === 'finished') {
      aim(waypoint);
      const said = reply ? [el('p', { textContent: reply })] : [];
      report(el('h2', { textContent: 'Mission complete' }), ...said, el('p', { textContent: mission.done ?? 'You made it.' }), el('p', { className: 'clock', textContent: `Time: ${minutes(run.seconds)}` }),
        el('div', { className: 'row' }, button('Go again', () => replay(), 'button'), button('Close', stop, 'link')));
      run = null;
      return;
    }
    if (state === 'failed') {
      aim(waypoint);
      report(el('h2', { textContent: 'Out of time' }), el('p', { textContent: 'You can start this mission again from the beginning.' }), el('div', { className: 'row' }, button('Try again', () => begin(mission, replay), 'button'), button('Close', stop, 'link')));
      run = null;
      return;
    }
    const top = el('p', { className: 'step', textContent: `${mission.title}, ${index + 1} of ${mission.steps.length}` });
    const said = reply ? [el('p', { className: 'reply', textContent: reply })] : [];
    if (step.do === 'go') {
      aim(step.at, step.who);
      report(top, ...said, el('h2', { textContent: step.text }), clock, el('div', { className: 'row' }, button('Give up', stop, 'link')));
      tick();
    } else if (step.do === 'skate') {
      aim(null);
      report(top, ...said, el('h2', { textContent: step.text }), el('div', { className: 'row' }, button('Give up', stop, 'link')));
    } else {
      aim(null);
      report(top, ...said, el('h2', { textContent: step.text }), el('div', { className: 'choices' }, ...step.options.map((o, k) => button(o.label, () => showStep(run?.choose(k) ?? undefined), 'button quiet'))), el('div', { className: 'row' }, button('Give up', stop, 'link')));
    }
  }
  function tick() {
    if (run?.step.do !== 'go') return;
    const { step } = run;
    const way = walker.ride ? 'ride' : walker.travel;
    const far = route.length ? lengthOf(route) : 0;
    const wrong = step.by && step.by !== way ? `, ${WAY[step.by]}` : '';
    const busy = step.stay && run.stayed > 0 ? `${Math.ceil(step.stay - run.stayed)} seconds more` : '';
    clock.textContent = busy || `${distance(far)} to go${wrong}${run.left === null ? '' : `, ${minutes(Math.ceil(run.left))} left`}`;
    clock.classList.toggle('late', run.left !== null && run.left < 15);
  }
  function startJob(job: Job) {
    const m = job.make({ place, features, details, streets, ground: world.ground.bind(world), afloat: world.afloat.bind(world), here: here() });
    if (!m) return hint('There’s nothing nearby for this one. Try from another part of town.');
    begin(m, () => startJob(job));
  }

  // Made by you, and shared with you

  let mine = store.get<unknown[]>(`missions:${place.id}`, []).map(readMission).filter((m) => m !== null);
  const keep = () => store.set(`missions:${place.id}`, mine);
  async function share(m: Mission) {
    const link = `${location.origin}/place/${place.id}#mission=${toLink(m)}`;
    try {
      await navigator.clipboard.writeText(link);
      hint('Link copied. Anyone who opens it can play your mission.');
    } catch {
      history.replaceState(null, '', link);
      hint('The link is in your address bar now. Copy it from there.');
    }
  }
  const dialog = $<HTMLDialogElement>('missions');
  function openMissions() {
    const list = $('jobs');
    list.replaceChildren(...JOBS.filter((job) => !job.only || [job.only].flat().includes(place.id)).map((job) => el('li', {}, icon(BADGES[job.id] ?? 'flag'), el('h3', { textContent: job.name }), el('p', { textContent: job.about }), button('Start', () => (dialog.close(), startJob(job)), 'button'))));
    $('mine').replaceChildren(
      ...(mine.length ? mine : []).map((m, i) =>
        el('li', {}, el('h3', { textContent: m.title }), el('p', { textContent: `${m.steps.length} ${m.steps.length === 1 ? 'step' : 'steps'}` }),
          el('div', { className: 'row' }, button('Play', () => begin(m), 'button'), button('Edit', () => (dialog.close(), edit(m, i)), 'link'), button('Copy link', () => (dialog.close(), void share(m)), 'link'), button('Share with everyone', () => (dialog.close(), publish(m)), 'link'),
            button('Delete', () => { mine.splice(i, 1); keep(); openMissions(); }, 'link')))));
    $('none').hidden = mine.length > 0;
    $('progress').textContent = `You’ve found ${found.size} of ${spots.length} sights in ${place.name}. Get close to one, without flying, to find it.`;
    if (!dialog.open) dialog.showModal();
    void everyone();
  }
  /** Missions other people have shared. */
  async function everyone() {
    const list = $('everyone');
    const note = $('everyone-none');
    try {
      const { missions } = await group.shared.missions();
      const good = missions.flatMap((r) => {
        const m = readMission(r.mission);
        return m ? [{ ...r, m }] : [];
      });
      note.hidden = good.length > 0;
      note.textContent = 'Nobody’s shared one here yet. Yours could be the first.';
      list.replaceChildren(...good.map(({ id, m, by, plays, mine: own }) => el('li', {}, el('h3', { textContent: m.title }),
        el('p', { textContent: `By ${by}${plays ? `, played ${plays} ${plays === 1 ? 'time' : 'times'}` : ''}` }),
        el('div', { className: 'row' }, button('Play', () => {
          begin(m);
          group.shared.played(id).catch(() => {});
        }, 'button'), own
          ? button('Stop sharing', () => group.shared.unpublish(id).then(everyone, (e: Error) => hint(e.message)), 'link')
          : button('Report', () => group.shared.report('mission', id).then(() => (dialog.close(), hint('Thanks. We’ll look at it.')), (e: Error) => (dialog.close(), hint(e.message))), 'link')))));
    } catch {
      list.replaceChildren();
      note.hidden = false;
      note.textContent = 'Shared missions didn’t load. Close this and open it again to retry.';
    }
  }
  function publish(m: Mission) {
    group.named('It goes on your mission, so people know who made it.', async () => {
      try {
        await group.shared.publish(m);
        hint('Shared. Anyone can find it under Missions.');
      } catch (e) {
        hint((e as Error).message);
      }
    });
  }
  $('open-missions').addEventListener('click', openMissions);

  // The editor stays beside the world, so you can walk to each stop and add it.

  const maker = $('maker');
  let draft: Step[] = [];
  let editing = -1;
  const field = (label: string, input: HTMLElement) => el('label', {}, label, input);
  function edit(m: Mission | null, index = -1) {
    editing = index;
    draft = structuredClone(m?.steps ?? []);
    $<HTMLInputElement>('maker-title').value = m?.title ?? '';
    $<HTMLInputElement>('maker-by').value = m?.by ?? '';
    $<HTMLInputElement>('maker-done').value = m?.done ?? '';
    maker.hidden = false;
    $('card').hidden = true;
    drawSteps();
  }
  function addStop(at: Point = here()) {
    draft.push({ do: 'go', text: `Go to stop ${draft.filter((s) => s.do === 'go').length + 1}`, at: [Math.round(at[0] * 10) / 10, Math.round(at[1] * 10) / 10] });
    drawSteps();
    $('maker-steps').lastElementChild?.scrollIntoView({ block: 'nearest' });
  }
  function drawSteps() {
    $('maker-steps').replaceChildren(
      ...draft.map((s, i) => {
        const text: HTMLInputElement = el('input', { value: s.text, maxLength: 240, oninput: () => (s.text = text.value) });
        const parts: Node[] = [field(s.do === 'choose' ? 'What to ask' : 'What to do', text)];
        if (s.do === 'go') {
          const by: HTMLSelectElement = el('select', { onchange: () => (by.value ? (s.by = by.value as Way) : delete s.by) }, new Option('Any way', ''), ...Object.entries(WAY).map(([v, t]) => new Option(t[0].toUpperCase() + t.slice(1), v)));
          by.value = s.by ?? '';
          const within: HTMLInputElement = el('input', { type: 'number', min: '5', max: '7200', placeholder: 'No limit', value: s.within ? String(s.within) : '', oninput: () => (Number(within.value) >= 5 ? (s.within = Number(within.value)) : delete s.within) });
          const stay: HTMLInputElement = el('input', { type: 'number', min: '1', max: '600', placeholder: 'None', value: s.stay ? String(s.stay) : '', oninput: () => (Number(stay.value) >= 1 ? (s.stay = Number(stay.value)) : delete s.stay) });
          const who: HTMLInputElement = el('input', { type: 'checkbox', checked: !!s.who, onchange: () => (who.checked ? (s.who = true) : delete s.who) });
          parts.push(el('div', { className: 'pair' }, field('How to get there', by), field('Seconds allowed', within), field('Seconds to stay', stay)), el('label', { className: 'check' }, who, 'Someone is waiting there'));
        } else if (s.do === 'choose') {
          s.options.forEach((o, k) => {
            const label: HTMLInputElement = el('input', { value: o.label, maxLength: 80, oninput: () => (o.label = label.value) });
            const reply: HTMLInputElement = el('input', { value: o.reply, maxLength: 240, oninput: () => (o.reply = reply.value) });
            parts.push(el('div', { className: 'pair' }, field(`Answer ${k + 1}`, label), field('What happens', reply)));
          });
          if (s.options.length < 4) parts.push(button('Add an answer', () => (s.options.push({ label: 'Another answer', reply: 'That works too.' }), drawSteps()), 'link'));
        }
        const row = el('div', { className: 'row' });
        if (i) row.append(button('Move up', () => (([draft[i - 1], draft[i]] = [draft[i], draft[i - 1]]), drawSteps()), 'link'));
        if (s.do === 'go') row.append(button('Move it here', () => ((s.at = here()), hint('Moved to where you’re standing.')), 'link'));
        row.append(button('Remove', () => (draft.splice(i, 1), drawSteps()), 'link'));
        return el('li', {}, ...parts, row);
      }),
    );
  }
  function finish(): Mission | null {
    const value = (id: string) => $<HTMLInputElement>(id).value.trim() || undefined;
    if (!draft.length) return hint('Add at least one stop first.'), null;
    const m = readMission({ v: 1, place: place.id, title: value('maker-title') ?? 'My mission', by: value('maker-by'), done: value('maker-done'), steps: draft });
    if (!m) return hint('Every step needs some text, and so does every answer.'), null;
    if (editing < 0) editing = mine.push(m) - 1;
    else mine[editing] = m;
    keep();
    return m;
  }
  $('make').addEventListener('click', () => {
    dialog.close();
    edit(null);
    hint('Walk to where your mission starts, then add a stop.');
  });
  $('maker-stop').addEventListener('click', () => addStop());
  $('maker-choice').addEventListener('click', () => {
    draft.push({ do: 'choose', text: 'What do you do?', options: [{ label: 'Help', reply: 'They thank you.' }, { label: 'Ask a question', reply: 'They tell you more.' }] });
    drawSteps();
  });
  $('maker-save').addEventListener('click', () => {
    if (!finish()) return;
    maker.hidden = true;
    hint('Saved in this browser. Find it under Missions.');
  });
  $('maker-play').addEventListener('click', () => {
    const m = finish();
    if (!m) return;
    maker.hidden = true;
    begin(m);
  });
  $('maker-close').addEventListener('click', () => (maker.hidden = true));

  // Finding the sights

  const spots = sights(features);
  const found = new Set(store.get<string[]>(`found:${place.id}`, []).filter((n) => spots.some((s) => s.name === n)));
  function lookAround() {
    if (walker.travel === 'fly') return;
    const s = spots.find((p) => !found.has(p.name) && Math.hypot(p.at[0] - walker.east, p.at[1] - walker.north) < 48);
    if (!s) return;
    found.add(s.name);
    store.set(`found:${place.id}`, [...found]);
    hint(`You found ${s.name}. That’s ${found.size} of ${spots.length}.`);
  }

  // The map

  const chart = new Chart(place, features, details, cover);
  const small = $<HTMLCanvasElement>('minimap');
  const mini = new Minimap(chart, small);
  const names = gazetteer(features, details);
  if (far) {
    const [e0, n0] = toLocal(far.map.center, ...place.center);
    const here = new Set(names.map((f) => f.name));
    for (const s of far.map.sights) if (!here.has(s.name)) names.push({ name: s.name, kind: 'Sight', at: [s.at[0] - e0, s.at[1] - n0] });
    for (const d of districts) if (d !== place) names.push({ name: d.name, kind: 'District', at: toLocal(place.center, ...d.center) });
    // One tap takes you to anywhere the city is known for.
    $('famous').replaceChildren(...far.map.sights.map((s) => button(s.name, () => {
      atlas.close();
      jump(...toLatLon(far.map.center, s.at), Math.atan2(s.face[0] - s.at[0], s.face[1] - s.at[1]), s.up);
    })));
  }
  $('famous').hidden = !far;
  const atlas = $<HTMLDialogElement>('atlas');
  const paper = $<HTMLCanvasElement>('paper');
  let middle: Point = [0, 0];
  let zoom = 0.4;
  let chosen: Found | null = null;
  const ink = () => paper.width / (paper.clientWidth || 1);
  let due = false;
  function drawMap() {
    if (due) return;
    due = true;
    requestAnimationFrame(() => {
      due = false;
      if (!atlas.open) return;
      const c = paper.getContext('2d')!;
      const scale = zoom * ink();
      chart.draw(c, middle, scale);
      drawMarks(c, { here: here(), look: walker.look, target: chosen?.at ?? target, route, pins: draft.length && !maker.hidden ? draft.flatMap((s) => (s.do === 'go' ? [s.at] : [])) : [] }, ink() / scale);
    });
  }
  /** How far the chosen place is, how long it takes and how hilly it is. */
  function sum() {
    const line = $('picked-trip');
    const how = by() ?? 'walk';
    const trip = chosen && find(chosen.at, how);
    $('picked-gentle').hidden = how === 'drive' || !chosen || (!wider && Math.hypot(...chosen.at) > place.radius - 30);
    if (!chosen || !trip?.found) {
      line.textContent = '';
      if (chosen && !everywhere) reachOut(sum);
      return;
    }
    const along = measure(trip.line);
    const long = along.at(-1)!;
    const time = Math.max(1, Math.round(long / PACE[how] / 60));
    let text = `${farOff(long)}, about ${time} min ${WAY[how]}.`;
    // Further off, the ground is only known well enough to add up the climb.
    const close = trip.line.every((p) => Math.hypot(...p) < place.radius);
    const ground = close ? world.ground.bind(world) : wider;
    if (how !== 'drive' && ground) {
      const { up, steepest } = climbOf(trip.line, along, pointAt, ground);
      const feet = Math.round((up * 3.281) / 10) * 10;
      text += up < 5 ? ' Mostly flat.' : close ? ` Climbs ${feet} ft, and the steepest part is ${Math.round(steepest * 100)}%.` : ` Climbs about ${feet} ft.`;
    }
    line.textContent = text;
  }
  gentle.addEventListener('change', () => {
    store.set('gentle', gentle.checked);
    sum();
    if (target) reroute();
    drawMap();
  });
  function choose(f: Found | null) {
    chosen = f;
    $('picked').hidden = !f;
    $('picked-name').textContent = f?.name ?? '';
    $('picked-stop').hidden = maker.hidden;
    sum();
    drawMap();
  }
  function openMap() {
    if (atlas.open) return atlas.close();
    middle = here();
    if (far) void chart.surround(`/world/cities/${cityId(place.city!)}/map.webp`, far.map, districts).then(drawMap);
    atlas.showModal();
    if (place.city && roads === features.roads) void cityRoads(place.city, place.center).then((all) => {
      if (!all) return;
      roads = [...features.roads, ...all];
      if (look.value && !chosen) seek();
    });
    if (place.city && far && places.spots === details?.shops) void citySpots(place.city, far.map.center, place.center).then((all) => {
      if (!all) return;
      places = { ...places, spots: all };
      const known = new Set(names.map((f) => f.name));
      wide = [...names];
      for (const s of all) if (!known.has(s.name)) known.add(s.name), wide.push({ name: s.name, kind: kindOf(s), at: s.at });
      if (look.value && !chosen) seek();
    });
    paper.width = paper.clientWidth * Math.min(2, devicePixelRatio);
    paper.height = paper.clientHeight * Math.min(2, devicePixelRatio);
    choose(null);
  }
  small.addEventListener('click', openMap);
  $('open-map').addEventListener('click', openMap);
  const held = new Map<number, { x: number; y: number }>();
  let moved = 0;
  paper.addEventListener('pointerdown', (e) => {
    paper.setPointerCapture(e.pointerId);
    if (!held.size) moved = 0;
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  const rescale = (by: number) => (zoom = Math.min(4, Math.max(far ? 0.035 : 0.1, zoom * by)));
  paper.addEventListener('pointermove', (e) => {
    const was = held.get(e.pointerId);
    if (!was) return;
    const other = [...held].find(([id]) => id !== e.pointerId)?.[1];
    if (other) rescale(Math.hypot(e.clientX - other.x, e.clientY - other.y) / (Math.hypot(was.x - other.x, was.y - other.y) || 1));
    else middle = [middle[0] - (e.clientX - was.x) / zoom, middle[1] + (e.clientY - was.y) / zoom];
    moved += Math.hypot(e.clientX - was.x, e.clientY - was.y);
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drawMap();
  });
  paper.addEventListener('pointerup', (e) => {
    held.delete(e.pointerId);
    if (moved > 6) return;
    const r = paper.getBoundingClientRect();
    const at: Point = [middle[0] + (e.clientX - r.left - r.width / 2) / zoom, middle[1] - (e.clientY - r.top - r.height / 2) / zoom];
    choose({ name: 'This spot', kind: '', at });
  });
  paper.addEventListener('pointercancel', (e) => held.delete(e.pointerId));
  paper.addEventListener('wheel', (e) => {
    e.preventDefault();
    rescale(Math.exp(-e.deltaY * 0.0015));
    drawMap();
  }, { passive: false });
  const look = $<HTMLInputElement>('search');
  const results = $('results');
  let roads: Road[] = features.roads;
  let places: Places = { spots: details?.shops ?? [], props: details?.props };
  /** Every name in the city, once they've loaded. */
  let wide = names;
  function seek() {
    const special = meant(look.value, { roads, places, center: place.center, here: here() });
    const list = [...special.slice(0, 8), ...search(wide, look.value).filter((f) => !special.some((s) => s.name === f.name))].slice(0, 8);
    results.replaceChildren(...list.map((f) => el('li', {}, button(f.name, () => {
      middle = f.at;
      zoom = Math.max(zoom, 0.9);
      results.replaceChildren();
      look.value = f.name;
      choose(f);
    }))));
    list.forEach((f, i) => special.includes(f) && results.children[i].firstElementChild!.append(el('small', { textContent: [f.name.toLowerCase().includes(f.kind.toLowerCase()) ? '' : f.kind, farOff(Math.hypot(f.at[0] - walker.east, f.at[1] - walker.north))].filter(Boolean).join(', ') })));
    if (look.value.trim() && !list.length) results.append(el('li', { textContent: 'Nothing found here. Try a name, two streets that cross, or a word like coffee or park.' }));
  }
  look.addEventListener('input', seek);
  $('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    results.querySelector('button')?.click();
  });
  $('picked-go').addEventListener('click', () => {
    if (!chosen) return;
    if (walker.ride) go('walk');
    atlas.close();
    if (far && Math.hypot(...chosen.at) > place.radius - 150) return jump(...toLatLon(place.center, chosen.at));
    walker.goTo(...chosen.at);
    reroute();
  });
  $('picked-route').addEventListener('click', () => {
    if (!chosen) return;
    waypoint = chosen.at;
    goal = chosen.name === 'This spot' ? '' : chosen.name;
    bound = { city: place.city, at: toLatLon(place.center, waypoint), name: goal };
    if (!run) aim(waypoint);
    atlas.close();
    hint(by() ? 'Follow the arrows. They find a new way if you leave the route.' : 'Fly or sail towards the light.');
  });
  $('picked-stop').addEventListener('click', () => {
    if (chosen) addStop(chosen.at);
    choose(null);
  });
  $('share-spot').addEventListener('click', async () => {
    const link = `${location.origin}/place/${place.id}#at=${walker.east.toFixed(0)},${walker.north.toFixed(0)},${((walker.look * 180) / Math.PI).toFixed(0)}`;
    atlas.close();
    try {
      await navigator.clipboard.writeText(link);
      hint('Link copied. It opens right where you’re standing.');
    } catch {
      history.replaceState(null, '', link);
      hint('The link is in your address bar now. Copy it from there.');
    }
  });
  for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => e.target === d && d.close());

  addEventListener('keydown', (e) => {
    if (!walker.active || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (atlas.open && e.code === 'KeyM' && e.target !== look) atlas.close();
    if ((e.target as Element).closest?.('input, textarea, select, dialog')) return;
    if (e.code === 'KeyM') openMap();
    if (e.code === 'KeyJ') openMissions();
    if (e.code === 'KeyN') describe();
  });

  // Links

  function readLink() {
    const [key, value = ''] = location.hash.slice(1).split('=');
    if (key === 'at') {
      const [e, n, deg] = value.split(',').map(Number);
      if ([e, n, deg].every(Number.isFinite)) walker.goTo(e, n, (deg * Math.PI) / 180);
    } else if (key === 'tour') {
      const job = JOBS.find((j) => j.id === value);
      if (job && (!job.only || job.only === place.id)) startJob(job);
    } else if (key === 'mission') {
      const m = fromLink(value);
      if (!m || m.place !== place.id) return hint('This mission link doesn’t work. Ask for a new one.');
      report(el('p', { className: 'step', textContent: m.by ? `A mission by ${m.by}` : 'A mission for you' }), el('h2', { textContent: m.title }),
        el('div', { className: 'row' }, button('Start', () => begin(m), 'button'), button('Save it', () => { mine.push(m); keep(); hint('Saved. Find it under Missions.'); }, 'link'), button('No thanks', stop, 'link')));
    }
  }
  readLink();
  addEventListener('hashchange', readLink);

  // Your phone, and the people and buildings around you

  const mobile = makePhone({
    walker, world, names, hint,
    startJob: (id) => {
      const job = JOBS.find((j) => j.id === id);
      if (job) startJob(job);
    },
    openMap, openMissions,
    taxi(to) {
      const line = streets.route(here(), to.at, 'drive');
      if (line.length < 3) return hint('You’re already there.');
      hint(`Your taxi to ${to.name} is on its way.`, 2600);
      setTimeout(() => {
        if (!walker.active) return;
        if (walker.ride) go('walk');
        const road = streets.route(here(), to.at, 'drive').slice(1, -1);
        if (road.length < 2) return walker.goTo(...to.at);
        walker.hail(road, () => {
          getOut();
          hint(`You’re at ${to.name}. This ride’s free.`);
        });
        sync();
      }, 2600);
    },
  });
  const group = together({ world, walker, place, mobile, hint });
  const levels = $<HTMLDialogElement>('lift');
  function chooseFloor() {
    const { inside } = walker;
    if (!inside) return;
    $('lift-floors').replaceChildren(...Array.from({ length: inside.storeys }, (_, k) => inside.storeys - 1 - k).map((k) => {
      const b = button(inside.floorName(k), () => (levels.close(), inside.call(k)), 'button quiet');
      b.disabled = k === inside.storey;
      return b;
    }));
    levels.showModal();
  }
  const table = dinner({ walker, world, hint, nearby: () => mobile.nearby(), chat: (who) => mobile.chat(who) });
  let doorway: ReturnType<PlaceScene['doorway']> = null;
  const ORDERS = ['Coffee and something warm. You feel better already.', 'The special. It’s exactly what the city tastes like.', 'You sit for a minute and watch people go by.'];
  let ordered = 0;
  /** What you could do right here on foot, most likely first. */
  function options(): { text: string; act: () => void } | null {
    if (mobile.talking) return null;
    const { inside } = walker;
    const who = mobile.nearby();
    if (inside) {
      if (inside.riding) return null;
      if (inside.inCabin) return { text: 'Choose a floor', act: chooseFloor };
      const meal = table.offer();
      if (meal) return meal;
      if (inside.atDoor) return { text: 'Go outside', act: () => walker.goOut() };
      if (who) return { text: talkTo(who.role), act: () => mobile.chat(who) };
      const kind = inside.kindAt(inside.storey);
      if (kind === 'clothes') return { text: 'Try on clothes', act: () => mobile.wardrobe(inside.name) };
      if (kind === 'food') return { text: 'Order something', act: () => hint(ORDERS[ordered++ % ORDERS.length]) };
      return null;
    }
    const outside = walker.ride ? null : table.offer();
    if (outside) return outside;
    const lift = walker.travel === 'walk' && !walker.ride ? gondola(place, ...here(), walker.aloft) : null;
    if (lift) return { text: lift.text, act: () => (walker.goTo(...lift.to, lift.look, lift.up), hint(lift.says)) };
    if (who) return { text: `Talk to the ${who.role.title}`, act: () => mobile.chat(who) };
    if (offered) return { text: `Drive this ${modelOf(offered.kind).name.toLowerCase()}`, act: takeParked };
    if (doorway) {
      const way = doorway;
      return { text: `Go into ${way.shop?.name ?? way.solid.building.name ?? 'this building'}`, act: () => {
        walker.goIn(way);
        const { inside: now } = walker;
        if (now) hint(now.storeys > 1 ? `${now.name}. ${now.storeys} floors${now.core?.lift ? ', with stairs and a lift' : ', up the stairs'}.` : now.name);
      } };
    }
    return null;
  }

  // A trip carries on into the next district.
  if (bound && bound.city === place.city) {
    waypoint = toLocal(place.center, ...bound.at);
    goal = bound.name;
    aim(waypoint);
  }
  $('way-stop').addEventListener('click', () => {
    waypoint = bound = null;
    goal = '';
    if (!run) aim(null);
    else board.hidden = true;
  });

  // Every so often, and every frame

  const speed = $('speed');
  setInterval(() => {
    if (!walker.active) return;
    lookAround();
    offered = walker.travel === 'walk' && !walker.ride && !walker.inside ? (world.parked?.nearest(walker.east, walker.north, 3.6) ?? null) : null;
    doorway = walker.travel === 'walk' && !walker.ride && !walker.inside && !offered ? world.doorway(...here()) : null;
    mobile.tick();
    garage.value = walker.model?.id ?? '';
    if (target) follow();
    if (waypoint && !run && there()) {
      waypoint = bound = null;
      goal = '';
      aim(null);
      hint('You’re here.');
      say('You’re here.');
    }
    tick();
  }, 250);
  let since = 0;
  return {
    /** Doing something tied to this district, so it wouldn't survive leaving. */
    get busy() {
      return !!run || !maker.hidden || group.building;
    },
    /** What the main button could do here, besides boarding transit. */
    offer(): { text: string; act: () => void } | null {
      if (group.building) return { text: 'Put it here', act: group.put };
      if (walker.hailed) return { text: 'Skip the ride', act: () => walker.skip() };
      if (walker.model) return Math.abs(walker.speed) < 3 || walker.model.flight ? { text: walker.model.rider && walker.model.group !== 'car' ? 'Get off' : 'Get out', act: getOut } : null;
      return walker.travel === 'walk' ? options() : null;
    },
    ontoStreet,
    update(dt: number) {
      group.update();
      table.update(dt);
      skate(dt);
      if (run?.update({ at: here(), way: walker.ride ? 'ride' : walker.travel, speed: walker.speed }, dt)) showStep();
      const step = run?.step;
      if (run && step?.do === 'go' && step.fire) {
        const putting = run.stayed > 0;
        // The fire is a few steps off, so you're facing it rather than standing in it.
        blaze.show([step.at[0] + 4, step.at[1] + 3], 1 - run.stayed / (step.stay ?? Infinity), putting ? walker.head.add({ x: 0, y: -0.6, z: 0 } as THREE.Vector3) : null);
      } else if (blaze.object.visible) blaze.show(null);
      world.yieldTo = walker.outline;
      if ((since += dt) < 1 / 24) return;
      since = 0;
      mini.draw({ here: here(), look: walker.look, target, route }, walker.travel === 'fly' || walker.travel === 'sail' ? 330 : walker.travel === 'walk' ? 130 : 210);
      speed.hidden = !walker.model;
      tricks.hidden = !(phone && walker.skating);
      walker.sink = tricks.hidden ? 0 : 1.4;
      $('climb').hidden = !(phone && walker.model?.flight);
      if (walker.model) speed.textContent = `${Math.round(Math.abs(walker.speed) * 2.237)} mph`;
    },
  };
}
