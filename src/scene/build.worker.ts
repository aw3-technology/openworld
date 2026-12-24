import { buildHouses, buildStreets, type Shape } from './build.ts';

addEventListener('message', ({ data: { half, place, features, terrain, props } }) => {
  const buffers = (s: Shape) => Object.values(s).map((a) => a.array.buffer);
  if (half === 'houses') {
    const made = buildHouses(place, features, terrain);
    postMessage(made, { transfer: made.buildings.flatMap((b) => buffers(b.shape)) });
  } else {
    const made = buildStreets(place, features, terrain, props);
    postMessage(made, { transfer: [...made.ground.flatMap(buffers), ...buffers(made.edges)] });
  }
});
