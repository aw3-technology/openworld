/**
 * Looks after the shared database. Run it against production with:
 *
 *   vercel env run -e production -- node scripts/db.ts migrate
 *   … waiting            models and reports to look at
 *   … show 12            lets everyone see model 12
 *   … refuse 12          turns model 12 down
 *   … hide message 40    takes something down (message, mission, piece, model or flag)
 *   … unhide message 40  puts it back
 *   … ban 7              stops maker 7 posting
 */
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL isn’t set.');
const sql = neon(url);
const [command, a, b] = process.argv.slice(2);
const TABLES: Record<string, string> = { message: 'messages', mission: 'missions', piece: 'pieces', model: 'models', flag: 'flags' };

if (command === 'migrate') {
  const statements = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8').replace(/^\s*--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean);
  for (const s of statements) await sql.query(s);
  console.log(`Ran ${statements.length} statements.`);
} else if (command === 'waiting') {
  console.table(await sql.query(`select m.id, m.title, k.name as by, m.maker, octet_length(m.file) as bytes, m.at from models m join makers k on k.id = m.maker where state = 'waiting' order by m.id`));
  console.table(await sql.query('select kind, target, count(*)::int as reports, max(reason) as reason from reports group by 1, 2 order by 3 desc limit 50'));
} else if (command === 'show' || command === 'refuse') {
  console.log(await sql.query('update models set state = $2 where id = $1 returning id, title, state', [a, command === 'show' ? 'shown' : 'refused']));
} else if ((command === 'hide' || command === 'unhide') && TABLES[a]) {
  console.log(await sql.query(`update ${TABLES[a]} set hidden = $2 where id = $1 returning id, hidden`, [b, command === 'hide']));
} else if (command === 'ban') {
  console.log(await sql.query('update makers set banned = true where id = $1 returning id, name', [a]));
} else console.log('Choose migrate, waiting, show, refuse, hide, unhide or ban.');
