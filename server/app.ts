import { createHash } from 'node:crypto';
import { readMission } from '../src/play/mission.ts';

/** Runs one statement. Neon in production, PGlite on your own machine. */
export type Query = <T = Record<string, unknown>>(sql: string, values?: unknown[]) => Promise<T[]>;

export const CLAIM = 60;
const NEAR = 600;
const HEAR = 250;
export const KINDS = ['bench', 'table', 'parasol', 'stall', 'lamp', 'planter', 'tree', 'palm', 'conifer', 'blossom', 'fence', 'arch', 'block', 'ball', 'cone', 'ramp', 'flag', 'art'];
const WAYS = ['walk', 'bike', 'drive', 'sail', 'fly', 'ride'];
const HAIRS = ['short', 'long', 'bun', 'curly', 'bald', 'cap', 'beanie', 'scarf'];
const TOPS = ['jacket', 'coat', 'tee', 'dress', 'hoodie', 'suit', 'tank'];

class Refusal extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
const no = (status: number, message: string): never => {
  throw new Refusal(status, message);
};
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

type Body = Record<string, unknown>;
const text = (v: unknown, most: number, what: string): string => {
  // Leave out control characters and the marks that flip or hide text.
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim() : '';
  return s && s.length <= most ? s : no(400, `${what} needs to be between 1 and ${most} characters.`);
};
const plain = (v: unknown, most: number, what: string): string => {
  const s = text(v, most, what);
  return /https?:|www\.|\b[a-z0-9-]+\.(com|net|org|ru|io|xyz|top|gg|co)\b/i.test(s) ? no(400, 'Links aren’t allowed here.') : s;
};
const number = (v: unknown, low: number, high: number, what: string): number => (typeof v === 'number' && Number.isFinite(v) && v >= low && v <= high ? v : no(400, `${what} is out of range.`));
const oneOf = (v: unknown, list: string[], what: string): string => (typeof v === 'string' && list.includes(v) ? v : no(400, `${what} isn’t one we know.`));
const color = (v: unknown): string => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : no(400, 'That colour doesn’t work.'));
const place = (v: unknown): string => (typeof v === 'string' && /^[a-z0-9-]{1,80}$/.test(v) ? v : no(400, 'Which place?'));
const id = (v: unknown): number => number(Number(v), 1, Number.MAX_SAFE_INTEGER, 'That number');
const look = (v: unknown) => {
  const l = (v ?? {}) as Body;
  return { hair: oneOf(l.hair, HAIRS, 'That hair'), hairColor: color(l.hairColor), skin: number(l.skin, 0, 1, 'Skin'), top: oneOf(l.top, TOPS, 'That top'), coat: color(l.coat), legs: oneOf(l.legs, ['trousers', 'shorts', 'skirt'], 'Those'), trousers: number(l.trousers, 0, 1, 'Fabric'), glasses: l.glasses === true };
};

/** Answers every request the world makes. `salt` keeps hashed addresses from being guessed. */
export async function handle(request: Request, db: Query, salt: string): Promise<Response> {
  try {
    return await route(request, db, salt);
  } catch (e) {
    if (e instanceof Refusal) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong at our end. Try again in a minute.' }, 500);
  }
}

async function route(request: Request, db: Query, salt: string): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const { method } = request;

  /** Allows something so many times in so many seconds. */
  const limit = async (key: string, most: number, seconds: number) => {
    const [row] = await db<{ count: number }>(
      `insert into limits (key, count, until) values ($1, 1, now() + $2 * interval '1 second')
       on conflict (key) do update set count = case when limits.until < now() then 1 else limits.count + 1 end, until = case when limits.until < now() then excluded.until else limits.until end returning count`, [key, seconds]);
    if (row.count > most) no(429, 'That’s a lot at once. Wait a moment, then try again.');
  };
  const address = () => hash(`${salt}:${new Date().toISOString().slice(0, 10)}:${request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0] ?? ''}`).slice(0, 24);
  const secret = () => {
    const s = request.headers.get('authorization')?.match(/^Bearer ([\w-]{32,64})$/)?.[1];
    return s ? hash(s) : null;
  };
  interface Maker { id: string; name: string; banned: boolean }
  const known = async (): Promise<Maker | null> => {
    const s = secret();
    return s ? ((await db<Maker>('select id::text, name, banned from makers where secret = $1', [s]))[0] ?? null) : null;
  };
  const maker = async (): Promise<Maker> => {
    const m = (await known()) ?? no(401, 'Choose a name first.');
    return m.banned ? no(403, 'You can’t post here any more.') : m;
  };
  const read = async (): Promise<Body> => {
    if (Number(request.headers.get('content-length') ?? 0) > 200_000) no(413, 'That’s too big.');
    const raw = await request.text();
    if (raw.length > 200_000) no(413, 'That’s too big.');
    try {
      const b = JSON.parse(raw);
      return b && typeof b === 'object' ? b : no(400, 'That didn’t make sense.');
    } catch {
      return no(400, 'That didn’t make sense.');
    }
  };

  if (method === 'GET' && path === 'missions') {
    const me = await known();
    const rows = await db(`select m.id::text, m.mission, m.plays, k.name as by, m.maker = $2 as mine from missions m join makers k on k.id = m.maker
      where m.place = $1 and not m.hidden and not k.banned order by m.at desc limit 60`, [place(url.searchParams.get('place')), me?.id ?? null]);
    return json({ missions: rows });
  }
  if (method === 'GET' && path === 'built') {
    const p = place(url.searchParams.get('place'));
    const me = await known();
    const [pieces, claims, flags, models] = await Promise.all([
      db(`select p.id::text, p.kind, p.east, p.north, p.up, p.turn, p.size, p.color, k.name as by, p.maker = $2 as mine from pieces p join makers k on k.id = p.maker where p.place = $1 and p.removed is null and not p.hidden and not k.banned order by p.id desc limit 5000`, [p, me?.id ?? null]),
      db(`select c.x, c.y, k.name as by, c.maker = $2 as mine from claims c join makers k on k.id = c.maker where c.place = $1 and not k.banned`, [p, me?.id ?? null]),
      db(`select f.id::text, f.east, f.north, f.text, f.maker = $2 as mine from flags f join makers k on k.id = f.maker where f.place = $1 and f.done is null and not f.hidden and not k.banned order by f.id desc limit 500`, [p, me?.id ?? null]),
      db(`select m.id::text, m.title, m.east, m.north, m.turn, m.size, m.state, k.name as by, m.maker = $2 as mine from models m join makers k on k.id = m.maker where m.place = $1 and not m.hidden and not k.banned and (m.state = 'shown' or (m.maker = $2 and m.state = 'waiting')) order by m.id desc limit 200`, [p, me?.id ?? null]),
    ]);
    return json({ pieces, claims, flags, models });
  }
  if (method === 'GET' && /^models\/\d+$/.test(path)) {
    const me = await known();
    const [row] = await db<{ file: Uint8Array | string; state: string }>(`select file, state from models where id = $1 and not hidden and (state = 'shown' or maker = $2)`, [id(path.slice(7)), me?.id ?? null]);
    if (!row) return json({ error: 'That model isn’t here.' }, 404);
    const bytes = typeof row.file === 'string' ? Buffer.from(row.file.replace(/^\\x/, ''), 'hex') : Buffer.from(row.file);
    return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'model/gltf-binary', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'attachment', 'Cache-Control': row.state === 'shown' ? 'public, max-age=86400' : 'private, no-store' } });
  }
  if (method !== 'POST') return json({ error: 'There’s nothing here.' }, 404);

  if (path === 'join') {
    const b = await read();
    const name = plain(b.name, 24, 'Your name');
    const s = secret() ?? no(400, 'That didn’t make sense.');
    const me = await known();
    if (me?.banned) no(403, 'You can’t post here any more.');
    if (!me) await limit(`join:${address()}`, 8, 86_400);
    else await limit(`name:${me.id}`, 5, 3600);
    await db('insert into makers (secret, name) values ($1, $2) on conflict (secret) do update set name = excluded.name', [s, name]);
    return json({ name });
  }
  if (path === 'here') {
    const b = await read();
    const who = secret() ?? no(401, 'Choose a name first.');
    const p = place(b.place);
    const at = [number(b.east, -5000, 5000, 'East'), number(b.north, -5000, 5000, 'North'), number(b.up, -20, 2000, 'Height'), number(b.turn, -1e4, 1e4, 'Direction')];
    const model = typeof b.model === 'string' && /^[a-z-]{1,24}$/i.test(b.model) ? b.model : null;
    const since = number(Number(b.since ?? 0), 0, Number.MAX_SAFE_INTEGER, 'That number');
    // Everyone online asks this every few seconds, so it's all one trip to the database.
    const [row] = await db<{ banned: boolean; count: number | null; people: unknown[]; messages: unknown[] }>(
      `with me as (select id, banned from makers where secret = $1),
      used as (
        insert into limits (key, count, until) select 'here:' || id, 1, now() + interval '60 seconds' from me where not banned
        on conflict (key) do update set count = case when limits.until < now() then 1 else limits.count + 1 end, until = case when limits.until < now() then excluded.until else limits.until end
        returning count),
      shown as (
        insert into presence (maker, place, east, north, up, turn, way, model, look, seen)
        select me.id, $2::text, $3::real, $4::real, $5::real, $6::real, $7::text, $8::text, $9::jsonb, now() from me, used where used.count <= 60
        on conflict (maker) do update set place = excluded.place, east = excluded.east, north = excluded.north, up = excluded.up, turn = excluded.turn, way = excluded.way, model = excluded.model, look = excluded.look, seen = now())
      select me.banned, (select count from used) as count,
        (select coalesce(json_agg(near), '[]') from (
          select k.id::text, k.name, p.east, p.north, p.up, p.turn, p.way, p.model, p.look from presence p join makers k on k.id = p.maker
          where p.place = $2 and p.seen > now() - interval '14 seconds' and p.maker <> me.id and not k.banned and abs(p.east - $3) < ${NEAR} and abs(p.north - $4) < ${NEAR}
          order by (p.east - $3) ^ 2 + (p.north - $4) ^ 2 limit 40) near) as people,
        (select coalesce(json_agg(heard order by heard.id::bigint), '[]') from (
          select m.id::text, m.text, k.name as by, k.id::text as from, m.maker = me.id as mine from messages m join makers k on k.id = m.maker
          where m.place = $2 and m.id > $10 and m.at > now() - interval '10 minutes' and not m.hidden and not k.banned and abs(m.east - $3) < ${HEAR} and abs(m.north - $4) < ${HEAR} order by m.id desc limit 30) heard) as messages
      from me`,
      [who, p, ...at, oneOf(b.way, WAYS, 'That way of travelling'), model, JSON.stringify(look(b.look)), since]);
    if (!row) no(401, 'Choose a name first.');
    if (row.banned) no(403, 'You can’t post here any more.');
    if ((row.count ?? 0) > 60) no(429, 'That’s a lot at once. Wait a moment, then try again.');
    // Now and then, clear out what's no longer needed.
    if (Math.random() < 0.01) {
      await db(`delete from messages where at < now() - interval '24 hours' and id not in (select target from reports where kind = 'message')`);
      await db(`delete from presence where seen < now() - interval '10 minutes'`);
      await db('delete from limits where until < now()');
    }
    return json({ people: row.people, messages: row.messages });
  }
  const me = await maker();

  if (path === 'leave') {
    await db('delete from presence where maker = $1', [me.id]);
    return json({});
  }
  if (path === 'say') {
    const b = await read();
    await limit(`say:${me.id}`, 12, 60);
    const line = plain(b.text, 200, 'Your message');
    // Heard where you really are, not wherever the request claims.
    const [m] = await db<{ id: string }>(`insert into messages (maker, place, east, north, text) select maker, place, east, north, $2 from presence where maker = $1 and seen > now() - interval '1 minute' returning id::text`, [me.id, line]);
    return m ? json({ id: m.id }) : no(409, 'Go online first, then say it again.');
  }
  if (path === 'report') {
    const b = await read();
    const kind = oneOf(b.kind, ['message', 'mission', 'piece', 'model', 'flag', 'person'], 'That');
    await limit(`report:${me.id}`, 30, 3600);
    const target = id(b.id);
    await db('insert into reports (kind, target, maker, reason) values ($1,$2,$3,$4) on conflict do nothing', [kind, target, me.id, b.reason ? text(b.reason, 240, 'The reason') : null]);
    // Three different people are enough to take something down until it's looked at.
    const table = { message: 'messages', mission: 'missions', piece: 'pieces', model: 'models', flag: 'flags', person: null }[kind as 'message'];
    if (table) await db(`update ${table} set hidden = true where id = $2 and (select count(*) from reports where kind = $1 and target = $2) >= 3`, [kind, target]);
    return json({});
  }
  if (path === 'missions') {
    await limit(`mission:${me.id}`, 10, 86_400);
    const m = readMission((await read()).mission) ?? no(400, 'That mission has something missing.');
    for (const s of [m.title, m.done, ...m.steps.flatMap((x) => (x.do === 'choose' ? [x.text, ...x.options.flatMap((o) => [o.label, o.reply])] : x.do === 'skate' ? [x.text, ...(x.land ?? [])] : [x.text]))]) if (s) plain(s, 240, 'Every step');
    const [row] = await db<{ id: string }>('insert into missions (maker, place, title, mission) values ($1,$2,$3,$4::jsonb) returning id::text', [me.id, place(m.place), m.title, JSON.stringify({ ...m, by: me.name })]);
    return json({ id: row.id });
  }
  if (path === 'missions/play') {
    await limit(`play:${me.id}`, 60, 3600);
    await db('update missions set plays = plays + 1 where id = $1', [id((await read()).id)]);
    return json({});
  }
  if (path === 'missions/remove') {
    await db('delete from missions where id = $1 and maker = $2', [id((await read()).id), me.id]);
    return json({});
  }
  /** Building on a claimed block is up to whoever claimed it. */
  const mayBuild = async (p: string, e: number, n: number) => {
    const [c] = await db<{ maker: string; name: string }>('select c.maker::text, k.name from claims c join makers k on k.id = c.maker where c.place = $1 and c.x = $2 and c.y = $3', [p, Math.floor(e / CLAIM), Math.floor(n / CLAIM)]);
    if (c && c.maker !== me.id) no(403, `${c.name} is building on this block. Try another one.`);
  };
  if (path === 'pieces') {
    const b = await read();
    await limit(`piece:${me.id}`, 120, 3600);
    const [p, e, n] = [place(b.place), number(b.east, -2600, 2600, 'East'), number(b.north, -2600, 2600, 'North')];
    await mayBuild(p, e, n);
    const [{ count }] = await db<{ count: number }>('select count(*)::int as count from pieces where maker = $1 and removed is null', [me.id]);
    if (count >= 400) no(409, 'You’ve placed 400 things, which is the most for now. Take one away to add another.');
    const [row] = await db<{ id: string }>('insert into pieces (maker, place, kind, east, north, up, turn, size, color) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id::text',
      [me.id, p, oneOf(b.kind, KINDS, 'That'), e, n, number(b.up ?? 0, 0, 60, 'Height'), number(b.turn, -1e4, 1e4, 'Direction'), number(b.size, 0.3, 8, 'Size'), color(b.color)]);
    return json({ id: row.id });
  }
  if (path === 'pieces/change') {
    const b = await read();
    await limit(`change:${me.id}`, 300, 3600);
    const [row] = await db('update pieces set turn = $3, size = $4, color = $5, up = $6 where id = $1 and maker = $2 and removed is null returning id::text', [id(b.id), me.id, number(b.turn, -1e4, 1e4, 'Direction'), number(b.size, 0.3, 8, 'Size'), color(b.color), number(b.up ?? 0, 0, 60, 'Height')]);
    return row ? json({}) : no(404, 'That isn’t yours to change.');
  }
  if (path === 'pieces/remove' || path === 'pieces/restore') {
    const away = path.endsWith('remove');
    const [row] = await db(`update pieces set removed = ${away ? 'now()' : 'null'} where id = $1 and maker = $2 returning id::text`, [id((await read()).id), me.id]);
    return row ? json({}) : no(404, 'That isn’t yours to change.');
  }
  if (path === 'claims') {
    const b = await read();
    await limit(`claim:${me.id}`, 30, 3600);
    const [p, x, y] = [place(b.place), Math.floor(number(b.east, -2600, 2600, 'East') / CLAIM), Math.floor(number(b.north, -2600, 2600, 'North') / CLAIM)];
    const [mine] = await db('delete from claims where place = $1 and x = $2 and y = $3 and maker = $4 returning x', [p, x, y, me.id]);
    if (mine) return json({ claimed: false });
    const [{ count }] = await db<{ count: number }>('select count(*)::int as count from claims where maker = $1', [me.id]);
    if (count >= 3) no(409, 'You can look after three blocks at a time. Let one go first.');
    const [row] = await db('insert into claims (place, x, y, maker) values ($1,$2,$3,$4) on conflict do nothing returning x', [p, x, y, me.id]);
    return row ? json({ claimed: true }) : no(409, 'Someone’s already building on this block.');
  }
  if (path === 'flags') {
    const b = await read();
    await limit(`flag:${me.id}`, 20, 86_400);
    const [row] = await db<{ id: string }>('insert into flags (maker, place, east, north, text) values ($1,$2,$3,$4,$5) returning id::text', [me.id, place(b.place), number(b.east, -2600, 2600, 'East'), number(b.north, -2600, 2600, 'North'), plain(b.text, 240, 'Your note')]);
    return json({ id: row.id });
  }
  if (path === 'models') {
    await limit(`model:${me.id}`, 5, 86_400);
    if (Number(request.headers.get('content-length') ?? 0) > 3_200_000) no(413, 'Models can be up to 3 MB.');
    const bytes = Buffer.from(await request.arrayBuffer());
    if (bytes.length > 3_200_000) no(413, 'Models can be up to 3 MB.');
    // A binary glTF file says so in its first four bytes, and must agree about its own length.
    if (bytes.length < 20 || bytes.toString('latin1', 0, 4) !== 'glTF' || bytes.readUInt32LE(8) !== bytes.length) no(400, 'That isn’t a .glb file.');
    const header = bytes.toString('utf8', 20, 20 + Math.min(bytes.readUInt32LE(12), bytes.length - 20));
    // Everything has to be inside the file, so opening it never calls another site.
    let parts: { uri?: string }[] = [];
    try {
      const g = JSON.parse(header);
      parts = [...(g.buffers ?? []), ...(g.images ?? [])];
    } catch {
      no(400, 'That .glb file is damaged.');
    }
    if (parts.some((x) => x?.uri !== undefined && !String(x.uri).startsWith('data:'))) no(400, 'That model links to other files. Export it with everything packed inside.');
    const q = url.searchParams;
    const [p, e, n] = [place(q.get('place')), number(Number(q.get('east')), -2600, 2600, 'East'), number(Number(q.get('north')), -2600, 2600, 'North')];
    await mayBuild(p, e, n);
    const [row] = await db<{ id: string }>(`insert into models (maker, place, title, file, east, north, turn, size) values ($1,$2,$3,decode($4,'hex'),$5,$6,$7,$8) returning id::text`,
      [me.id, p, plain(q.get('title'), 60, 'Its name'), bytes.toString('hex'), e, n, number(Number(q.get('turn')), -1e4, 1e4, 'Direction'), number(Number(q.get('size')), 0.01, 100, 'Size')]);
    return json({ id: row.id });
  }
  if (path === 'forget') {
    await db('delete from makers where id = $1', [me.id]);
    return json({});
  }
  return json({ error: 'There’s nothing here.' }, 404);
}
