import { beforeAll, expect, test } from 'vitest';
import { handle, type Query } from '../server/app.ts';
import { localDatabase } from '../server/local.ts';

let db: Query;
beforeAll(async () => {
  db = await localDatabase();
});
const LOOK = { hair: 'short', hairColor: '#241a14', skin: 0.6, top: 'tee', coat: '#ffb300', legs: 'trousers', trousers: 0.5, glasses: false };
const HERE = { place: 'sf', east: 0, north: 0, up: 0, turn: 0, way: 'walk', look: LOOK };
const as = (who: string) => async (path: string, body?: unknown, raw?: Uint8Array<ArrayBuffer>) => {
  const r = await handle(new Request(`https://x.test/api/${path}`, { method: body || raw ? 'POST' : 'GET', headers: { Authorization: `Bearer ${who.padEnd(40, 'x')}` }, body: raw ?? (body ? JSON.stringify(body) : undefined) }), db, 'salt');
  return { status: r.status, body: r.headers.get('content-type')?.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer()) };
};
const [ana, ben, cy, dee] = ['ana', 'ben', 'cy', 'dee'].map(as);

test('people nearby see each other and hear what’s said', async () => {
  expect((await ana('here', HERE)).status).toBe(401);
  for (const [who, name] of [[ana, 'Ana'], [ben, 'Ben'], [cy, 'Cy'], [dee, 'Dee']] as const) expect((await who('join', { name })).status).toBe(200);
  await ana('here', HERE);
  const seen = (await ben('here', { ...HERE, east: 30 })).body;
  expect(seen.people.map((p: { name: string }) => p.name)).toEqual(['Ana']);
  expect((await ana('say', { text: 'Hello' })).status).toBe(200);
  const heard = (await ben('here', { ...HERE, east: 30 })).body.messages;
  expect(heard).toMatchObject([{ text: 'Hello', by: 'Ana', mine: false }]);
  expect((await cy('here', { ...HERE, east: 2000 })).body).toEqual({ people: [], messages: [] });
  await ana('leave', {});
  expect((await ben('here', HERE)).body.people).toEqual([]);
});

test('refuses links, bad looks, silly numbers and too much at once', async () => {
  await ana('here', HERE);
  expect((await ana('say', { text: 'go to evil.com' })).status).toBe(400);
  expect((await ana('say', { text: ' \u202e ' })).status).toBe(400);
  expect((await ana('here', { ...HERE, east: 1e9 })).status).toBe(400);
  expect((await ana('here', { ...HERE, look: { ...LOOK, hair: '<b>' } })).status).toBe(400);
  let last = 200;
  for (let i = 0; i < 14; i++) last = (await ana('say', { text: `line ${i}` })).status;
  expect(last).toBe(429);
});

test('missions are shared, and three reports take one down', async () => {
  const mission = { v: 1, place: 'sf', title: 'Walk', steps: [{ do: 'go', text: 'Go', at: [1, 2] }] };
  expect((await ana('missions', { mission: { ...mission, steps: [] } })).status).toBe(400);
  const { id } = (await ana('missions', { mission })).body;
  expect((await ben('missions?place=sf')).body.missions).toMatchObject([{ id, by: 'Ana', mine: false }]);
  await ben('missions/remove', { id });
  expect((await ben('missions?place=sf')).body.missions).toHaveLength(1);
  for (let i = 0; i < 3; i++) await ben('report', { kind: 'mission', id: Number(id) });
  expect((await ben('missions?place=sf')).body.missions).toHaveLength(1);
  await cy('report', { kind: 'mission', id: Number(id) });
  await dee('report', { kind: 'mission', id: Number(id) });
  expect((await ben('missions?place=sf')).body.missions).toHaveLength(0);
});

test('claimed blocks belong to one builder, and things can be put back', async () => {
  const bench = { place: 'sf', kind: 'bench', east: 10, north: 10, turn: 0, size: 1, color: '#aa5533' };
  expect((await ana('claims', { place: 'sf', east: 10, north: 10 })).body).toEqual({ claimed: true });
  expect((await ben('pieces', bench)).status).toBe(403);
  const { id } = (await ana('pieces', bench)).body;
  const count = async () => (await cy('built?place=sf')).body.pieces.length;
  expect(await count()).toBe(1);
  expect((await ben('pieces/remove', { id })).status).toBe(404);
  await ana('pieces/remove', { id });
  expect(await count()).toBe(0);
  await ana('pieces/restore', { id });
  expect(await count()).toBe(1);
});

test('models stay private until somebody approves them', async () => {
  const glb = (g: unknown) => {
    const text = Buffer.from(JSON.stringify(g).padEnd(Math.ceil(JSON.stringify(g).length / 4) * 4));
    const out = Buffer.alloc(20 + text.length);
    out.write('glTF');
    [2, out.length, text.length, 0x4e4f534a].forEach((v, i) => out.writeUInt32LE(v, 4 + i * 4));
    text.copy(out, 20);
    return new Uint8Array(out);
  };
  const to = 'models?place=sf&title=Shed&east=300&north=300&turn=0&size=1';
  expect((await ana(to, undefined, new Uint8Array(40))).status).toBe(400);
  expect((await ana(to, undefined, glb({ images: [{ uri: 'https://evil.test/x.png' }] }))).status).toBe(400);
  const { id } = (await ana(to, undefined, glb({ asset: { version: '2.0' } }))).body;
  expect((await ben(`models/${id}`)).status).toBe(404);
  expect((await ben('built?place=sf')).body.models).toHaveLength(0);
  expect((await ana(`models/${id}`)).status).toBe(200);
  await db(`update models set state = 'shown'`);
  expect(((await ben(`models/${id}`)).body as Uint8Array).length).toBeGreaterThan(20);
});

test('leaving for good removes everything you made', async () => {
  await ana('forget', {});
  const { pieces, claims, models } = (await ben('built?place=sf')).body;
  expect([pieces, claims, models].map((l) => l.length)).toEqual([0, 0, 0]);
});
