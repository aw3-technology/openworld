import type { Point } from '../geo/types.ts';
import type { Job, Town } from './jobs.ts';
import type { Step } from './mission.ts';

interface Stop {
  /** The building to stop outside, or a spot. */
  where: RegExp | Point;
  name: string;
  tell: string;
  ask: [label: string, reply: string][];
}
const SF = 'downtown-san-francisco';
/** Each has its own page too, made in site/pages.ts. */
export const TOURS: { id: string; name: string; about: string; done: string; stops: Stop[] }[] = [
  {
    id: 'tour-chinatown', name: 'Tour: Chinatown and North Beach', about: 'Six stops on foot, from the Dragon Gate to Coit Tower',
    done: 'That’s the tour. The view from up here takes in everywhere you’ve walked.',
    stops: [
      { where: [-714, -318], name: 'the Dragon Gate', tell: 'This gate opened in 1970, with materials given by Taiwan. Guess what its middle sign says.', ask: [['“All under heaven is for the good of the people”', 'Right. The words are Sun Yat-sen’s.'], ['“Welcome to San Francisco”', 'Not quite. It says “All under heaven is for the good of the people”, words of Sun Yat-sen.']] },
      { where: /old saint mary/i, name: 'Old Saint Mary’s', tell: 'Finished in 1854, this was California’s first cathedral. What did it come through in 1906?', ask: [['The earthquake and the fire', 'Yes. The walls stood, though the fire gutted the inside.'], ['A flood', 'It was the earthquake and the fire. The walls stood, though the inside was gutted.']] },
      { where: /sentinel building/i, name: 'the Sentinel Building', tell: 'Work on this copper-clad corner had begun when the 1906 earthquake hit. Which film director later bought it?', ask: [['Francis Ford Coppola', 'Yes, in the 1970s. His company still has its offices here.'], ['Alfred Hitchcock', 'He filmed all over the city, but it was Francis Ford Coppola.']] },
      { where: /city lights/i, name: 'City Lights', tell: 'A poet, Lawrence Ferlinghetti, helped open this bookshop in 1953. What landed him in court?', ask: [['Publishing “Howl”', 'Yes. The judge ruled that the poem wasn’t obscene, which mattered to publishers everywhere.'], ['Selling without a licence', 'It was publishing Allen Ginsberg’s “Howl”. The judge ruled it wasn’t obscene.']] },
      { where: /saints peter and paul/i, name: 'Saints Peter and Paul Church', tell: 'People call this the Italian cathedral of the West. Its spires went up in the 1920s and 30s. How tall are they?', ask: [['About 58 metres', 'Right. You can see them from most of North Beach.'], ['About 100 metres', 'About 58, though they look taller from the park.']] },
      { where: /coit tower/i, name: 'Coit Tower', tell: 'Lillie Hitchcock Coit left the city money to make it more beautiful, and this was built with it in 1933. Who did she adore?', ask: [['Firefighters', 'Yes. She chased engines as a girl, and was an honorary member of Engine Company No. 5.'], ['Sailors', 'It was firefighters. She was an honorary member of Engine Company No. 5.']] },
    ],
  },
  {
    id: 'tour-hill', name: 'Tour: Union Square to Nob Hill', about: 'Shops, cables and mansions, over four stops',
    done: 'That’s the tour. It’s all downhill from here, so take a cable car.',
    stops: [
      { where: [-880, -600], name: 'Union Square', tell: 'The column marks Admiral Dewey’s victory at Manila Bay in 1898. Where does the square’s name come from?', ask: [['Rallies for the Union in the Civil War', 'Right. They were held here just before and during the war.'], ['A trade union', 'It’s from rallies held here for the Union side in the Civil War.']] },
      { where: /flood building/i, name: 'the Flood Building', tell: 'This opened in 1904 and lived through the earthquake two years later. What else is next door?', ask: [['The Powell cable car turntable', 'Yes. Crews still turn the cars round by hand.'], ['The Ferry Building', 'That’s at the other end of Market Street. Here it’s the Powell cable car turntable.']] },
      { where: /cable car powerhouse/i, name: 'the cable car powerhouse', tell: 'Every cable under the city’s streets is pulled from here. How fast do they run?', ask: [['About 15 km/h', 'Yes, 9.5 miles an hour, all day long.'], ['About 40 km/h', 'It’s about 15, or 9.5 miles an hour.']] },
      { where: /grace cathedral/i, name: 'Grace Cathedral', tell: 'Railway baron Charles Crocker’s mansions stood here until 1906. The family gave the land. When was the cathedral finished?', ask: [['1964', 'Yes. It took 36 years to build.'], ['1906', 'That’s when the mansions burned. The cathedral was finished in 1964.']] },
    ],
  },
];

/** The kerb nearest a building with this name. */
function find(t: Town, where: RegExp | Point): Point | null {
  if (!(where instanceof RegExp)) return where;
  const b = t.features.buildings.find((x) => x.name && where.test(x.name));
  const shop = t.details?.shops.find((s) => where.test(s.name));
  const ring = b?.rings[0];
  const middle: Point | undefined = ring ? [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length] : shop?.at;
  return middle ? (t.streets.nodes[t.streets.nearest(middle)] ?? middle) : null;
}

export const TOUR_JOBS: Job[] = TOURS.map(({ id, name, about, done, stops }) => ({
  id, name, about, only: SF,
  make(t) {
    const steps = stops.flatMap((s): Step[] => {
      const at = find(t, s.where);
      return at ? [{ do: 'go', text: `Walk to ${s.name}`, at }, { do: 'choose', text: s.tell, options: s.ask.map(([label, reply]) => ({ label, reply })) }] : [];
    });
    return steps.length > 2 ? { v: 1, place: t.place.id, title: name, done, steps } : null;
  },
}));
