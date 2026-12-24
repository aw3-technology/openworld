import { neon } from '@neondatabase/serverless';
import { handle, type Query } from '../server/app.ts';

const address = process.env.DATABASE_URL;
const sql = address ? neon(address) : null;
const db: Query = async (text, values = []) => (await sql!.query(text, values)) as never;

const answer = (request: Request) =>
  sql ? handle(request, db, address!) : Response.json({ error: 'Sharing isn’t set up on this copy of OpenWorld.' }, { status: 503 });
export const GET = answer;
export const POST = answer;
