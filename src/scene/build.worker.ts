import { buildCity, type Shape } from './build.ts';

addEventListener('message', (e) => {
  const city = buildCity(e.data.place, e.data.features, e.data.terrain);
  const buffers = (s: Shape) => Object.values(s).map((a) => a.array.buffer);
  const move = [...city.ground.flatMap(buffers), ...buffers(city.edges), ...city.buildings.flatMap((b) => buffers(b.shape))];
  postMessage(city, { transfer: move });
});
