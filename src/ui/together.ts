import * as THREE from 'three';
import type { Place } from '../geo/types.ts';
import { withCoat } from '../modules/folk.ts';
import { Others } from '../modules/others.ts';
import { leafy } from '../modules/flora.ts';
import { PIECES, Pieces } from '../modules/pieces.ts';
import { Scatter, type Spot } from '../modules/scatter.ts';
import { Shared, type Built, type Line, type Piece } from '../net/shared.ts';
import type { PlaceScene } from '../scene/place.ts';
import { moverMaterial } from '../scene/shapes.ts';
import type { Walker } from '../scene/walker.ts';
import { $, button, el, store } from './dom.ts';
import type { phone, Look } from './phone.ts';
import { LOOK } from './phone.ts';

/** Metres along each side of a block somebody can claim. The server uses the same number. */
const CLAIM = 60;
const PAINT: [string, string][] = [['#c0493a', 'Brick'], ['#ffc42e', 'Yellow'], ['#3f7f5a', 'Green'], ['#2f6db8', 'Blue'], ['#efece5', 'White'], ['#26282b', 'Black'], ['#8a5a34', 'Wood'], ['#b8b4aa', 'Stone'], ['#d98a9c', 'Pink'], ['#7a5a86', 'Plum']];

interface Host {
  world: PlaceScene;
  walker: Walker;
  place: Place;
  mobile: ReturnType<typeof phone>;
  hint(text: string, ms?: number): void;
}

/** Everything shared between people: being here together, chat, and building. */
export function together({ world, walker, place, mobile, hint }: Host) {
  const shared = new Shared(place.id);
  const others = new Others((v) => (v.way === 'sail' ? world.waterAt(v.east, v.north) : world.floor(v.east, v.north)), world.nightfall);
  const pieces = new Pieces(world.floor.bind(world), world.nightfall, leafy);
  world.add(others, pieces);
  const tell = (e: unknown) => hint(e instanceof Error ? e.message : 'That didn’t work. Try again in a minute.');
  const muted = new Set(store.get<string[]>('muted', []));

  const screen = $('phone-screen');

  // Being here

  let online: boolean = !!shared.name && store.get<boolean>('online', false);
  let since = 0;
  let heard: Line[] = [];
  let busy = false;
  let misses = 0;
  /** Where you last said you were. Alone and standing still, there's no need to say so as often. */
  let lastBeat = { east: NaN, north: NaN, turn: 0, quiet: 0, alone: false };
  let onHeard = () => {};
  async function beat() {
    if (!online || !walker.active || document.hidden || busy) return;
    const moved = Math.hypot(walker.east - lastBeat.east, walker.north - lastBeat.north) > 0.3 || Math.abs(walker.heading - lastBeat.turn) > 0.2;
    if (!(moved || Number.isNaN(lastBeat.east)) && lastBeat.alone && ++lastBeat.quiet < 3) return;
    busy = true;
    try {
      const base = walker.travel === 'sail' ? world.waterAt(walker.east, walker.north) : world.floor(walker.east, walker.north);
      const r = await shared.here({
        east: walker.east, north: walker.north, up: Math.max(-20, walker.body.position.y - base), turn: walker.heading % (Math.PI * 2),
        way: walker.ride ? 'ride' : walker.travel, model: walker.model?.id ?? null, look: { ...LOOK, ...store.get<Partial<Look>>('look', {}) }, since,
      });
      misses = 0;
      lastBeat = { east: walker.east, north: walker.north, turn: walker.heading, quiet: 0, alone: !r.people.length };
      if (!online) return;
      others.see(r.people.filter((p) => !muted.has(p.id)));
      const fresh = r.messages.filter((m) => !muted.has(m.from));
      for (const m of r.messages) since = Math.max(since, Number(m.id));
      for (const m of fresh) {
        if (m.mine) continue;
        others.speak(m.from, m.text);
        if (!screen.querySelector('.say')?.checkVisibility()) hint(`${m.by}: ${m.text}`, 7000);
      }
      heard = [...heard, ...fresh].slice(-40);
      if (fresh.length) onHeard();
    } catch (e) {
      // A dropped request now and then is fine. Give up only when it keeps happening.
      if (++misses === 4) {
        setOnline(false);
        tell(e);
      }
    } finally {
      busy = false;
    }
  }
  setInterval(beat, 3000);
  function setOnline(on: boolean) {
    online = on;
    lastBeat.east = NaN;
    store.set('online', on);
    misses = 0;
    if (on) void beat();
    else {
      others.see([]);
      heard = [];
      if (shared.name) shared.leave().catch(() => {});
    }
  }
  addEventListener('pagehide', () => online && void shared.leave().catch(() => {}));

  /** Asks for a name once, then carries on. */
  type Show = (title: string, ...children: Node[]) => void;
  function named(show: Show, back: () => Node, why: string, then: () => void) {
    if (shared.name) return then();
    const name = el('input', { type: 'text', maxLength: 24, required: true });
    const wrong = el('p', { className: 'wrong' });
    wrong.setAttribute('role', 'alert');
    const form = el('form', { onsubmit: async (e) => {
      e.preventDefault();
      try {
        await shared.join(name.value.trim());
        then();
      } catch (x) {
        wrong.textContent = (x as Error).message;
      }
    } }, el('label', {}, 'Your name here', name), wrong, el('button', { className: 'button', textContent: 'Continue' }));
    const terms = el('p', {}, 'Everyone can see this name, so don’t use your full one. You need to be 13 or older. By continuing you agree to the ', el('a', { href: '/terms', target: '_blank', textContent: 'terms' }), '.');
    show('Choose a name', el('p', { textContent: why }), form, terms, back());
    name.focus();
  }

  function meet(show: Show, back: () => Node) {
    named(show, back, 'You’ll see other people nearby, and they’ll see you.', () => room(show, back));
  }
  function room(show: Show, back: () => Node) {
    onHeard = () => {};
    const forget = button('Delete my name and everything I’ve shared', () => sure(show, back));
    if (!online) return show('Nearby', el('p', { textContent: 'You’re on your own here. Go online to see who’s around and talk to them.' }), button('Go online', () => (setOnline(true), room(show, back)), 'button'), forget, back());
    const list = el('ul', { className: 'people chat' });
    const count = el('p');
    const draw = () => {
      if (!list.isConnected && list.parentNode) return;
      count.textContent = others.count ? `${others.count} ${others.count === 1 ? 'person' : 'people'} near you.` : 'Nobody’s near you right now.';
      list.replaceChildren(...heard.slice(-12).map((m) => {
        const row = el('li', {}, el('h3', { textContent: m.mine ? 'You' : m.by }), el('p', { textContent: m.text }));
        if (!m.mine) row.append(el('div', { className: 'row' },
          button('Report', () => shared.report('message', m.id).then(() => hint('Thanks. We’ll look at it.'), tell)),
          button('Hide them', () => {
            muted.add(m.from);
            store.set('muted', [...muted]);
            heard = heard.filter((x) => x.from !== m.from);
            draw();
            void beat();
          })));
        return row;
      }));
      list.scrollTop = list.scrollHeight;
    };
    const say = el('input', { type: 'text', maxLength: 200, placeholder: 'Say something', autocomplete: 'off' });
    say.setAttribute('aria-label', 'Say something');
    const form = el('form', { className: 'say', onsubmit: async (e) => {
      e.preventDefault();
      const text = say.value.trim();
      if (!text) return;
      say.value = '';
      try {
        await shared.say(text);
        void beat();
      } catch (x) {
        say.value = text;
        tell(x);
      }
    } }, say, el('button', { className: 'button', textContent: 'Say it' }));
    show('Nearby', count, list, form, button('Go offline', () => (setOnline(false), room(show, back))), forget, back());
    onHeard = draw;
    draw();
    say.focus();
  }
  function sure(show: Show, back: () => Node) {
    show('Delete everything?', el('p', { textContent: 'This removes your name, messages, missions you’ve shared and everything you’ve built. It can’t be undone.' }),
      button('Delete it all', async () => {
        try {
          setOnline(false);
          await shared.forget();
          hint('Everything you shared is gone.');
          await load();
          show('Deleted', el('p', { textContent: 'You can come back any time with a new name.' }), back());
        } catch (e) {
          tell(e);
        }
      }, 'button'), back());
  }

  // What people have built

  let built: Built = { pieces: [], claims: [], flags: [], models: [] };
  const drawn = new Set<string>();
  async function load() {
    built = await shared.built();
    const now = new Set(built.pieces.map((p) => p.id));
    for (const id of drawn) if (!now.has(id)) {
      pieces.remove(id);
      drawn.delete(id);
    }
    for (const p of built.pieces) if (!drawn.has(p.id)) {
      pieces.add(p);
      drawn.add(p.id);
    }
    pieces.mark(built, CLAIM);
    for (const m of built.models) shared.model(m.id).then((f) => pieces.show(m.id, f, m)).catch(() => {});
  }
  // Building is an extra: without it the city still works.
  load().catch(() => {});
  setInterval(() => walker.active && !document.hidden && load().catch(() => {}), 60_000);

  const builder = $('builder');
  const wrong = $('builder-wrong');
  const pick = $<HTMLSelectElement>('builder-kind');
  const size = $<HTMLInputElement>('builder-size');
  const turn = $<HTMLInputElement>('builder-turn');
  const high = $<HTMLInputElement>('builder-up');
  for (const [id, p] of Object.entries(PIECES)) pick.append(new Option(p.name, id));
  let color = PIECES[pick.value].color;
  const paint = $('builder-colors');
  const paints = () => paint.replaceChildren(...[[PIECES[pick.value].color, 'Its own colour'] as [string, string], ...PAINT.filter(([v]) => v !== PIECES[pick.value].color)].map(([v, name]) => {
    const b = el('button', { type: 'button', title: name, onclick: () => {
      color = v;
      paints();
      changed = true;
    } });
    b.setAttribute('aria-label', name);
    b.setAttribute('aria-pressed', String(v === color));
    b.style.background = v;
    return b;
  }));
  paints();

  /** What you're about to put down, shown in front of you. */
  let ghost: { kind: string; spot: Spot; pool: Scatter } | null = null;
  let changed = false;
  let near: Piece | null = null;
  const history: { text: string; undo(): Promise<void> }[] = [];
  const spot = () => {
    const reach = 3 + Number(size.value);
    return { east: walker.east + Math.sin(walker.look) * reach, north: walker.north + Math.cos(walker.look) * reach };
  };
  const chosen = () => ({ kind: pick.value, ...spot(), up: Number(high.value), turn: (Number(turn.value) * Math.PI) / 180, size: Number(size.value), color });
  function preview() {
    const c = chosen();
    if (ghost?.kind !== c.kind) {
      drop();
      const { make, leafy: leaves } = PIECES[c.kind];
      const made = make();
      const pool = new Scatter([], [{ geometry: leaves ? made : withCoat(made, 1), material: leaves ? leafy() : moverMaterial(world.nightfall) }], { range: 9000, max: 1, step: 0 });
      ghost = { kind: c.kind, spot: { east: 0, north: 0, up: 0 }, pool };
      pool.add(ghost.spot);
      world.scene.add(pool.object);
    }
    Object.assign(ghost!.spot, { east: c.east, north: c.north, up: world.floor(c.east, c.north) + c.up, turn: c.turn, scale: c.size, tint: new THREE.Color(c.color), matrix: undefined });
    ghost!.pool.refresh();
    ghost!.pool.update({ focus: walker.body.position });
  }
  function drop() {
    if (!ghost) return;
    ghost.pool.object.removeFromParent();
    ghost.pool.object.traverse((o) => o instanceof THREE.InstancedMesh && o.dispose());
    ghost = null;
  }
  const said = (e: unknown) => (wrong.textContent = e instanceof Error ? e.message : '');
  async function put() {
    const c = chosen();
    try {
      const { id } = await shared.put(c);
      const p: Piece = { ...c, id, by: shared.name, mine: true };
      built.pieces.push(p);
      pieces.add(p);
      drawn.add(id);
      history.push({ text: `Undo adding the ${PIECES[p.kind].name.toLowerCase()}`, undo: () => away(p) });
      said(null);
      status();
    } catch (e) {
      said(e);
    }
  }
  async function away(p: Piece) {
    await shared.take(p.id);
    pieces.remove(p.id);
    drawn.delete(p.id);
    built.pieces = built.pieces.filter((x) => x.id !== p.id);
  }
  async function takeAway(p: Piece) {
    try {
      await away(p);
      history.push({ text: `Put the ${PIECES[p.kind].name.toLowerCase()} back`, undo: async () => {
        await shared.restore(p.id);
        built.pieces.push(p);
        pieces.add(p);
        drawn.add(p.id);
      } });
      said(null);
      status();
    } catch (e) {
      said(e);
    }
  }
  async function repaint(p: Piece) {
    const before = { ...p };
    const after = { ...p, turn: (Number(turn.value) * Math.PI) / 180, size: Number(size.value), up: Number(high.value), color };
    const set = async (to: Piece) => {
      await shared.change(to);
      Object.assign(p, to);
      pieces.change(p);
    };
    try {
      await set(after);
      history.push({ text: 'Undo the change', undo: () => set(before) });
      said(null);
      status();
    } catch (e) {
      said(e);
    }
  }
  const blockAt = () => built.claims.find((c) => c.x === Math.floor(walker.east / CLAIM) && c.y === Math.floor(walker.north / CLAIM));
  let shown = '';
  function status() {
    near = pieces.nearest(walker.east, walker.north, 7);
    const block = blockAt();
    const key = [near?.id, block?.by, block?.mine, history.length].join();
    if (key === shown) return;
    shown = key;
    $('builder-block').textContent = block ? (block.mine ? 'You’re looking after this block. Only you can add to it.' : `${block.by} is building on this block.`) : 'Nobody’s claimed this block.';
    $('builder-claim').textContent = block?.mine ? 'Let this block go' : 'Claim this block';
    $('builder-claim').hidden = !!block && !block.mine;
    const last = history.at(-1);
    const p = near;
    $('builder-near').replaceChildren(
      ...(p ? [el('p', { textContent: `${PIECES[p.kind].name} by ${p.mine ? 'you' : p.by}` }), el('div', { className: 'row' }, ...(p.mine
        ? [button('Take it away', () => void takeAway(p)), button('Give it these settings', () => void repaint(p))]
        : [button('Report it', () => shared.report('piece', p.id).then(() => hint('Thanks. We’ll look at it.'), said))]))] : []),
      ...(last ? [button(last.text, async () => {
        try {
          history.pop();
          await last.undo();
          said(null);
        } catch (e) {
          said(e);
        }
        shown = '';
        status();
      })] : []));
  }
  function build(show: Show, back: () => Node) {
    named(show, back, 'It goes on everything you build, so people know who made it.', () => {
      $<HTMLDialogElement>('phone').close();
      $('card').hidden = true;
      $('maker').hidden = true;
      builder.hidden = false;
      document.body.toggleAttribute('data-building', true);
      pieces.marking = true;
      shown = '';
      status();
      hint('It appears in front of you. Walk and turn to line it up.');
    });
  }
  const finish = () => {
    builder.hidden = true;
    document.body.toggleAttribute('data-building', false);
    pieces.marking = false;
    drop();
  };
  $('builder-close').addEventListener('click', finish);
  pick.addEventListener('change', () => {
    color = PIECES[pick.value].color;
    paints();
    pick.blur();
  });
  $('builder-claim').addEventListener('click', async () => {
    try {
      const { claimed } = await shared.claim(walker.east, walker.north);
      hint(claimed ? 'This block’s yours to build on.' : 'Anyone can build here now.');
      await load();
      said(null);
      status();
    } catch (e) {
      said(e);
    }
  });
  const file = $<HTMLInputElement>('builder-file');
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    if (f.size > 3_000_000) return said(new Error('Models can be up to 3 MB. Try fewer or smaller textures.'));
    const c = chosen();
    const at = { east: walker.east + Math.sin(walker.look) * 10, north: walker.north + Math.cos(walker.look) * 10, turn: c.turn, size: c.size };
    try {
      hint('Sending your model.');
      const { id } = await shared.upload(f, f.name.replace(/\.glb$/i, '').replace(/[._-]+/g, ' ').slice(0, 60) || 'Model', at.east, at.north, at.turn, at.size);
      await pieces.show(id, await f.arrayBuffer(), at);
      said(null);
      hint('It’s here, but only you can see it until we’ve checked it.');
    } catch (e) {
      said(e);
    }
  });

  // Something's wrong

  function wrongHere(show: Show, back: () => Node) {
    named(show, back, 'So we know who to thank.', () => {
      const text = el('textarea', { maxLength: 240, rows: 4, required: true });
      const form = el('form', { onsubmit: async (e) => {
        e.preventDefault();
        try {
          await shared.flag(walker.east, walker.north, text.value.trim());
          show('Thank you', el('p', { textContent: 'Your note is pinned where you’re standing. People building here will see it.' }), back());
          void load();
        } catch (x) {
          tell(x);
        }
      } }, el('label', {}, 'What’s different in real life?', text), el('button', { className: 'button', textContent: 'Pin the note here' }));
      show('Something’s wrong', form, back());
      text.focus();
    });
  }

  mobile.extra.push(['Nearby', meet], ['Build', build], ['Fix this', wrongHere]);
  addEventListener('keydown', (e) => {
    if (!walker.active || e.metaKey || e.ctrlKey || e.altKey || e.repeat || (e.target as Element).closest?.('input, textarea, select, button, dialog')) return;
    if (e.code === 'Enter') mobile.app('Nearby');
    if (e.code === 'KeyB') builder.hidden ? mobile.app('Build') : finish();
    if (e.code === 'Escape') finish();
  });

  let ticks = 0;
  return {
    shared,
    get building() {
      return !builder.hidden;
    },
    put: () => void put(),
    named: (why: string, then: () => void) => mobile.sheet((show, back) => named(show, back, why, () => ($<HTMLDialogElement>('phone').close(), then()))),
    update() {
      if (builder.hidden) return;
      if (walker.inside) return finish();
      if (changed || ghost?.kind !== pick.value || ghost) preview();
      changed = false;
      if (++ticks % 12 === 0) status();
    },
  };
}
