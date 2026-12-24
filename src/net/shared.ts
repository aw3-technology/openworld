import type { Mission } from '../play/mission.ts';
import { store } from '../ui/dom.ts';
import type { Look } from '../ui/phone.ts';

export interface Visitor {
  id: string;
  name: string;
  east: number;
  north: number;
  up: number;
  turn: number;
  way: string;
  model: string | null;
  look: Look;
}
export interface Line {
  id: string;
  text: string;
  by: string;
  from: string;
  mine: boolean;
}
export interface Piece {
  id: string;
  kind: string;
  east: number;
  north: number;
  up: number;
  turn: number;
  size: number;
  color: string;
  by: string;
  mine: boolean;
}
export interface Built {
  pieces: Piece[];
  claims: { x: number; y: number; by: string; mine: boolean }[];
  flags: { id: string; east: number; north: number; text: string; mine: boolean }[];
  models: { id: string; title: string; east: number; north: number; turn: number; size: number; state: string; by: string; mine: boolean }[];
}

/** Talks to the part of OpenWorld that's shared between people. Everything else works without it. */
export class Shared {
  place: string;
  name: string;
  private secret: string;

  constructor(place: string) {
    this.place = place;
    this.name = store.get('name', '');
    this.secret = store.get('secret', '');
  }
  private async ask<T>(path: string, body?: unknown, raw?: Blob): Promise<T> {
    let r: Response;
    try {
      r = await fetch(`/api/${path}`, { method: body || raw ? 'POST' : 'GET', headers: { ...(this.secret && { Authorization: `Bearer ${this.secret}` }), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: raw ?? (body ? JSON.stringify(body) : undefined) });
    } catch {
      throw new Error('You seem to be offline. Check your connection, then try again.');
    }
    const data = r.headers.get('content-type')?.includes('json') ? await r.json() : null;
    if (!r.ok) throw new Error(data?.error ?? 'That didn’t work. Try again in a minute.');
    return data as T;
  }
  /** Picks a name. The secret made here is the only proof it's you, and it stays in this browser. */
  async join(name: string) {
    if (!this.secret) this.secret = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const r = await this.ask<{ name: string }>('join', { name });
    this.name = r.name;
    store.set('name', this.name);
    store.set('secret', this.secret);
  }
  here = (at: { east: number; north: number; up: number; turn: number; way: string; model: string | null; look: Look; since: number }) => this.ask<{ people: Visitor[]; messages: Line[] }>('here', { place: this.place, ...at });
  leave = () => this.ask('leave', {});
  say = (text: string) => this.ask<{ id: string }>('say', { text });
  report = (kind: 'message' | 'mission' | 'piece' | 'model' | 'flag' | 'person', id: string) => this.ask('report', { kind, id: Number(id) });
  missions = () => this.ask<{ missions: { id: string; mission: Mission; plays: number; by: string; mine: boolean }[] }>(`missions?place=${this.place}`);
  publish = (mission: Mission) => this.ask<{ id: string }>('missions', { mission });
  played = (id: string) => this.ask('missions/play', { id });
  unpublish = (id: string) => this.ask('missions/remove', { id });
  built = () => this.ask<Built>(`built?place=${this.place}`);
  put = (p: Pick<Piece, 'kind' | 'east' | 'north' | 'up' | 'turn' | 'size' | 'color'>) => this.ask<{ id: string }>('pieces', { place: this.place, ...p });
  change = (p: Piece) => this.ask('pieces/change', p);
  take = (id: string) => this.ask('pieces/remove', { id });
  restore = (id: string) => this.ask('pieces/restore', { id });
  claim = (east: number, north: number) => this.ask<{ claimed: boolean }>('claims', { place: this.place, east, north });
  flag = (east: number, north: number, text: string) => this.ask<{ id: string }>('flags', { place: this.place, east, north, text });
  upload = (file: Blob, title: string, east: number, north: number, turn: number, size: number) => this.ask<{ id: string }>(`models?${new URLSearchParams({ place: this.place, title, east: String(east), north: String(north), turn: String(turn), size: String(size) })}`, undefined, file);
  /** A model's file. Unapproved ones only open for whoever sent them. */
  async model(id: string): Promise<ArrayBuffer> {
    const r = await fetch(`/api/models/${id}`, { headers: this.secret ? { Authorization: `Bearer ${this.secret}` } : {} });
    if (!r.ok) throw new Error('That model didn’t load.');
    return r.arrayBuffer();
  }
  /** Deletes you and everything you made. */
  async forget() {
    await this.ask('forget', {});
    this.name = this.secret = '';
    store.set('name', '');
    store.set('secret', '');
  }
}
