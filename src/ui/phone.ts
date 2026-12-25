import type { Point } from '../geo/types.ts';
import type { Hair, Top } from '../modules/figures.ts';
import type { Someone } from '../modules/folk.ts';
import { lineOf, person, ROLES } from '../modules/roles.ts';
import type { PlaceScene } from '../scene/place.ts';
import type { Walker } from '../scene/walker.ts';
import { $, button, el, icon, store } from './dom.ts';
import { search, type Found } from './map.ts';

export interface Look {
  hair: Hair;
  hairColor: string;
  skin: number;
  top: Top;
  coat: string;
  legs: 'trousers' | 'shorts' | 'skirt';
  trousers: number;
  glasses: boolean;
}
export const LOOK: Look = { hair: 'short', hairColor: '#241a14', skin: 0.62, top: 'jacket', coat: '#ffb300', legs: 'trousers', trousers: 0.5, glasses: false };
interface Contact {
  role: string;
  seed: number;
}
export interface PhoneHost {
  walker: Walker;
  world: PlaceScene;
  names: Found[];
  hint(text: string, ms?: number): void;
  startJob(id: string): void;
  openMap(): void;
  openMissions(): void;
  /** Hails a taxi to somewhere. */
  taxi(to: Found): void;
}

const HAIRS: [Hair, string][] = [['short', 'Short'], ['long', 'Long'], ['bun', 'Bun'], ['curly', 'Curly'], ['bald', 'None'], ['cap', 'Cap'], ['beanie', 'Beanie'], ['scarf', 'Headscarf']];
const TOPS: [Top, string][] = [['jacket', 'Jacket'], ['coat', 'Long coat'], ['hoodie', 'Hoodie'], ['tee', 'T-shirt'], ['tank', 'Vest top'], ['suit', 'Suit'], ['dress', 'Dress']];
const LEGS: [Look['legs'], string][] = [['trousers', 'Trousers'], ['shorts', 'Shorts'], ['skirt', 'Skirt']];
const COLORS: [string, string][] = [['#ffb300', 'Yellow'], ['#c0392b', 'Red'], ['#1f4e79', 'Navy'], ['#2f6b4f', 'Green'], ['#f2efe8', 'White'], ['#1d1e22', 'Black'], ['#7a5a86', 'Plum'], ['#d98a9c', 'Pink'], ['#7d8a94', 'Grey'], ['#b8773a', 'Tan']];
const HAIR_COLORS: [string, string][] = [['#17110d', 'Black'], ['#3b2416', 'Dark brown'], ['#7a5230', 'Brown'], ['#c79a5b', 'Blonde'], ['#a4482a', 'Red'], ['#d8d6d1', 'Grey'], ['#3f6d98', 'Blue']];
const SKINS: [number, string][] = [[0, 'Deep'], [0.2, 'Dark brown'], [0.4, 'Brown'], [0.62, 'Tan'], [0.82, 'Light'], [1, 'Pale']];
const CLOTHS: [number, string][] = [[0.1, 'Denim'], [0.5, 'Charcoal'], [0.7, 'Khaki'], [0.9, 'Navy']];

/** What each app's icon is. */
const APPS: Record<string, string> = { Contacts: 'people', Taxi: 'taxi', Map: 'map', Missions: 'flag', Camera: 'camera', You: 'you', Nearby: 'near', Build: 'build', 'Fix this': 'fix' };

const picker = <T extends string | number>(label: string, options: [T, string][], now: T, set: (v: T) => void) => {
  const s: HTMLSelectElement = el('select', { onchange: () => set(options[s.selectedIndex][0]) }, ...options.map(([, t]) => new Option(t)));
  s.selectedIndex = Math.max(0, options.findIndex(([v]) => v === now));
  return el('label', {}, label, s);
};
const swatches = (label: string, options: [string | number, string][], now: string | number, set: (v: never) => void) => {
  const group = el('div', { className: 'swatches' });
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  for (const [v, name] of options) {
    const b = el('button', { type: 'button', title: name, onclick: () => {
      set(v as never);
      for (const o of group.children) o.setAttribute('aria-pressed', String(o === b));
    } });
    b.setAttribute('aria-label', name);
    b.setAttribute('aria-pressed', String(v === now));
    b.style.background = typeof v === 'string' ? v : `color-mix(in srgb-linear, rgb(94 65 51), rgb(207 169 145) ${v * 100}%)`;
    group.append(b);
  }
  return el('div', { className: 'field' }, el('span', { textContent: label }), group);
};

/** Your phone: people you've met, taxis, the camera and how you look. */
export function phone(host: PhoneHost) {
  const { walker, world, hint } = host;
  const dialog = $<HTMLDialogElement>('phone');
  const screen = $('phone-screen');
  const talk = $('talk');
  const look: Look = { ...LOOK, ...store.get<Partial<Look>>('look', {}) };
  const wear = () => {
    walker.wear(look);
    store.set('look', look);
  };
  wear();
  const contacts = store.get<Contact[]>('contacts', []).filter((c) => ROLES[c.role]);

  const show = (title: string, ...children: Node[]) => screen.replaceChildren(el('h2', { textContent: title }), ...children);
  const back = () => button('Back', home, 'link');
  function home() {
    const app = (name: string, act: () => void) => {
      const b = button(name, act, 'app');
      b.prepend(icon(APPS[name] ?? 'globe'));
      return b;
    };
    show($('conditions').textContent!.split(',')[0],
      el('div', { className: 'apps' },
        app('Contacts', people), app('Taxi', cab), app('Map', () => (dialog.close(), host.openMap())), app('Missions', () => (dialog.close(), host.openMissions())),
        app('Camera', () => (dialog.close(), camera(true))), app('You', you), ...extra.map(([name, open]) => app(name, () => open(show, back)))));
  }
  /** Apps other parts of the game add. */
  const extra: [string, (show: (title: string, ...children: Node[]) => void, back: () => Node) => void][] = [];

  function people() {
    const list = contacts.map((c) => {
      const { name, number } = person(c.seed, ROLES[c.role]);
      return el('li', {}, el('h3', { textContent: name }), el('p', { textContent: `${cap(ROLES[c.role].title)}, ${number}` }), button('Call', () => call(c), 'button quiet'));
    });
    show('Contacts', list.length ? el('ul', { className: 'people' }, ...list) : el('p', { textContent: 'Nobody yet. Talk to people in the city and swap numbers.' }), back());
  }
  let calls = 0;
  function call(c: Contact) {
    const role = ROLES[c.role];
    const { name } = person(c.seed, role);
    show(`Calling ${name}`, el('p', { textContent: 'It’s ringing.' }), back());
    setTimeout(() => {
      if (!dialog.open || !screen.textContent?.startsWith(`Calling ${name}`)) return;
      show(name, el('p', { className: 'said', textContent: lineOf(role, ++calls) }),
        el('div', { className: 'row' }, ...(role.job ? [button('Ask if they need help', () => (dialog.close(), host.startJob(role.job!)), 'button')] : []), button('Hang up', people, 'link')));
    }, 1400);
  }

  function cab() {
    const field = el('input', { type: 'search', placeholder: 'Where to?', autocomplete: 'off' });
    field.setAttribute('aria-label', 'Where to?');
    const list = el('ul', { className: 'people' });
    const fill = () => {
      const found = field.value.trim() ? search(host.names, field.value) : host.names.filter((f) => /^(ferry building|coit tower|transamerica pyramid|oracle park|pier 39|grace cathedral|macy's)$/i.test(f.name)).slice(0, 6);
      list.replaceChildren(...found.map((f) => el('li', {}, button(f.name, () => (dialog.close(), host.taxi(f)), 'link'))));
    };
    field.addEventListener('input', fill);
    fill();
    show('Taxi', field, list, back());
    field.focus();
  }

  function you() {
    show('You', picker('Hair or hat', HAIRS, look.hair, (v) => ((look.hair = v), wear())), swatches('Hair or hat colour', HAIR_COLORS, look.hairColor, (v) => ((look.hairColor = v), wear())), swatches('Skin', SKINS, look.skin, (v) => ((look.skin = v), wear())),
      picker('Glasses', [['no', 'None'], ['yes', 'Round glasses']], look.glasses ? 'yes' : 'no', (v) => ((look.glasses = v === 'yes'), wear())), el('p', { textContent: 'For new clothes, go into any clothes shop.' }), back());
  }
  /** The rail in a clothes shop. */
  function wardrobe(shop: string) {
    show(shop, picker('Top', TOPS, look.top, (v) => ((look.top = v), wear())), swatches('Colour', COLORS, look.coat, (v) => ((look.coat = v), wear())), picker('Bottoms', LEGS, look.legs, (v) => ((look.legs = v), wear())), picker('Fabric', CLOTHS, look.trousers, (v) => ((look.trousers = v), wear())),
      button('Wear it out', () => dialog.close(), 'button'));
    open(false);
  }

  function open(fresh = true) {
    if (fresh) home();
    // Not modal, so you can see yourself change.
    if (!dialog.open) dialog.show();
  }
  const toggle = () => (dialog.open ? dialog.close() : open());
  $('open-phone').addEventListener('click', toggle);
  $('phone-close').addEventListener('click', () => dialog.close());

  // The camera hides everything but the world.

  function camera(on: boolean) {
    document.body.toggleAttribute('data-photo', on);
    $('camera').hidden = !on;
    if (on) hint('Drag to frame your shot.', 3000);
  }
  $('camera-done').addEventListener('click', () => camera(false));
  $('camera-shoot').addEventListener('click', () => {
    const view = $<HTMLCanvasElement>('view');
    // The picture is only there right after a frame is drawn.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      // Signed in the corner, so whoever it's sent to can find their way here.
      const signed = el('canvas', { width: view.width, height: view.height });
      const pen = signed.getContext('2d')!;
      const size = Math.max(16, Math.round(Math.min(view.width, view.height) * 0.026));
      pen.drawImage(view, 0, 0);
      pen.font = `700 ${size}px "Gabarito Variable", sans-serif`;
      pen.textAlign = 'right';
      pen.shadowColor = 'rgb(0 0 0 / 0.55)';
      pen.shadowBlur = size * 0.5;
      pen.fillStyle = '#fff';
      pen.fillText('openworld.one', view.width - size, view.height - size);
      signed.toBlob(async (blob) => {
        if (!blob) return hint('The photo didn’t work. Try again.');
        const file = new File([blob], `openworld-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.jpg`, { type: 'image/jpeg' });
        if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) return navigator.share({ files: [file] }).catch(() => {});
        const a = el('a', { href: URL.createObjectURL(blob), download: file.name });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        hint('Photo saved to your downloads.');
      }, 'image/jpeg', 0.93);
    }));
  });

  // Talking to people

  let with_: { who: Someone; at: Point } | null = null;
  let said = 0;
  function chat(who: Someone) {
    with_ = { who, at: [walker.east, walker.north] };
    const { name } = person(who.seed, who.role);
    const known = () => contacts.some((c) => c.seed === who.seed);
    const words = el('p', { className: 'said', textContent: lineOf(who.role, said++) });
    const row = el('div', { className: 'row' });
    const fill = () => row.replaceChildren(
      ...(who.role.job ? [button('Can I help?', () => (hush(), host.startJob(who.role.job!)), 'button')] : []),
      button('Keep talking', () => (words.textContent = lineOf(who.role, said++)), 'link'),
      ...(known() ? [] : [button('Swap numbers', () => {
        contacts.push({ role: who.role.id, seed: who.seed });
        store.set('contacts', contacts);
        words.textContent = `Sure. It’s ${person(who.seed).number}. Call me any time.`;
        fill();
      }, 'link')]),
      button('Say goodbye', hush, 'link'));
    fill();
    talk.replaceChildren(el('h2', { textContent: name }), el('p', { textContent: `${cap(who.role.title)}${who.place ? `, ${who.place}` : ''}` }), words, row);
    talk.hidden = false;
  }
  function hush() {
    with_ = null;
    talk.hidden = true;
  }

  addEventListener('keydown', (e) => {
    if (!walker.active || e.metaKey || e.ctrlKey || e.altKey || e.repeat || (e.target as Element).closest?.('input, textarea, select')) return;
    if (e.code === 'KeyP') toggle();
    if (e.code === 'Escape') {
      camera(false);
      hush();
      dialog.close();
    }
  });
  return {
    chat, wardrobe, open, extra,
    /** Opens one of the added apps straight away. */
    app(name: string) {
      open();
      extra.find(([n]) => n === name)?.[1](show, back);
    },
    sheet(draw: (show: (title: string, ...children: Node[]) => void, back: () => Node) => void) {
      open();
      draw(show, back);
    },
    get talking() {
      return with_ !== null;
    },
    /** People you could talk to from here. */
    nearby: (): Someone | null => (walker.inside ? walker.inside.nearest() : (world.folk?.nearest(walker.east, walker.north) ?? null)),
    tick() {
      if (with_ && Math.hypot(walker.east - with_.at[0], walker.north - with_.at[1]) > 5) hush();
    },
  };
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
