import { COURSES, dishOf, MENU, type Meal } from '../modules/meal.ts';
import type { Someone } from '../modules/folk.ts';
import type { Role } from '../modules/roles.ts';
import type { PlaceScene } from '../scene/place.ts';
import type { Walker } from '../scene/walker.ts';
import { $, el } from './dom.ts';

const MOST = 5;
export const talkTo = (r: Role) => `Talk to ${r.name ?? `the ${r.title}`}`;

/** Sitting down, reading the menu, ordering and eating. */
export function dinner({ walker, world, hint, nearby, chat }: { walker: Walker; world: Pick<PlaceScene, 'seatNear' | 'dine'>; hint: (text: string, ms?: number) => void; nearby: () => Someone | null; chat: (who: Someone) => void }) {
  const dialog = $<HTMLDialogElement>('menu');
  const order = $<HTMLButtonElement>('menu-order');
  const eyes = $<HTMLInputElement>('eyes');
  let meal: Meal | null = null;
  const picked = new Set<string>();

  const count = () => {
    order.disabled = !picked.size;
    order.textContent = picked.size ? `Order ${picked.size} ${picked.size === 1 ? 'thing' : 'things'}` : 'Pick something first';
    const plates = [...picked].filter((id) => !dishOf(id).drink).length;
    const drinks = picked.size - plates;
    // Only so much fits on the table.
    const room = Math.min(MOST, walker.seated?.seat.spots.length ?? MOST);
    for (const box of dialog.querySelectorAll<HTMLInputElement>('input')) box.disabled = !box.checked && (dishOf(box.value).drink ? drinks >= 1 : plates >= room);
  };
  function read() {
    picked.clear();
    $('menu-title').textContent = walker.inside?.name ?? 'Hillstone';
    $('menu-list').replaceChildren(...COURSES.map((c) => el('section', {}, el('h3', { textContent: c }), ...MENU.filter((d) => d.course === c).map((d) => {
      const box = el('input', { type: 'checkbox', value: d.id });
      box.addEventListener('change', () => {
        if (box.checked) picked.add(d.id);
        else picked.delete(d.id);
        count();
      });
      return el('label', {}, el('span', {}, el('strong', { textContent: d.name }), el('small', { textContent: d.about })), box);
    }))));
    count();
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  order.addEventListener('click', () => {
    dialog.close();
    const { seated, inside } = walker;
    if (!seated) return;
    meal ??= inside?.dine ? inside.dine(seated.seat) : world.dine(seated.seat);
    meal.onServed = (d) => hint(`${d.length > 1 ? 'Here’s your food' : `Here’s your ${d[0].drink ? d[0].name.toLowerCase() : d[0].name}`}. Enjoy.`);
    meal.order(MENU.filter((d) => picked.has(d.id)));
    hint('Good choice. It won’t be long.');
  });
  function leave() {
    meal?.dispose();
    meal = null;
    if (dialog.open) dialog.close();
  }

  return {
    /** What the main button does about food, if anything. */
    offer(): { text: string; act: () => void } | null {
      const { inside, seated } = walker;
      const who = nearby();
      if (!seated) {
        const seat = inside ? inside.seatNear?.() : world.seatNear(walker.east, walker.north);
        if (!seat) return null;
        // With someone close by as well, it's whichever you're looking at.
        const pull = ([e, n]: [number, number]) => {
          const [x, y] = [e - walker.east, n - walker.north];
          const d = Math.hypot(x, y);
          return d - (1.4 * (x * Math.sin(walker.look) + y * Math.cos(walker.look))) / (d || 1);
        };
        if (who && pull(who.at) < pull(seat.at)) return null;
        return { text: 'Sit down', act: () => {
          walker.sitDown(seat);
          hint('Have a look at the menu. Start walking when you want to get up.', 6000);
        } };
      }
      if (meal?.waiting) return who ? { text: talkTo(who.role), act: () => chat(who) } : { text: 'Stand up', act: () => walker.standUp() };
      if (meal?.left) return { text: 'Take a bite', act: () => {
        const b = meal?.bite();
        if (b?.done) hint(b.allDone ? `${b.dish.taste} That’s everything.` : b.dish.taste, 5000);
      } };
      return { text: meal ? 'Order something else' : 'Look at the menu', act: read };
    },
    update(dt: number) {
      if (meal && !walker.seated) leave();
      if (eyes.checked !== walker.ownEyes) eyes.checked = walker.ownEyes;
      meal?.update(dt);
    },
  };
}
