-- Safe to run again: every statement checks first.
create table if not exists makers (
  id bigint generated always as identity primary key,
  -- A hash of the secret kept in the person's browser. The secret itself is never stored.
  secret text not null unique,
  name text not null,
  created timestamptz not null default now(),
  banned boolean not null default false
);
create unlogged table if not exists presence (
  maker bigint primary key references makers(id) on delete cascade,
  place text not null,
  east real not null, north real not null, up real not null, turn real not null,
  way text not null, model text, look jsonb not null,
  seen timestamptz not null default now()
);
create index if not exists presence_place on presence (place, seen);
create table if not exists messages (
  id bigint generated always as identity primary key,
  maker bigint not null references makers(id) on delete cascade,
  place text not null, east real not null, north real not null,
  text text not null,
  hidden boolean not null default false,
  at timestamptz not null default now()
);
create index if not exists messages_recent on messages (place, at);
create table if not exists missions (
  id bigint generated always as identity primary key,
  maker bigint not null references makers(id) on delete cascade,
  place text not null, title text not null, mission jsonb not null,
  plays integer not null default 0,
  hidden boolean not null default false,
  at timestamptz not null default now()
);
create index if not exists missions_place on missions (place, hidden, at desc);
create table if not exists pieces (
  id bigint generated always as identity primary key,
  maker bigint not null references makers(id) on delete cascade,
  place text not null, kind text not null,
  east real not null, north real not null, up real not null default 0, turn real not null, size real not null, color text not null,
  hidden boolean not null default false,
  at timestamptz not null default now(),
  -- Taken away, but kept so it can be put back.
  removed timestamptz
);
create index if not exists pieces_place on pieces (place) where removed is null;
create table if not exists claims (
  place text not null, x integer not null, y integer not null,
  maker bigint not null references makers(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (place, x, y)
);
create table if not exists flags (
  id bigint generated always as identity primary key,
  maker bigint not null references makers(id) on delete cascade,
  place text not null, east real not null, north real not null, text text not null,
  hidden boolean not null default false,
  at timestamptz not null default now(), done timestamptz
);
create table if not exists models (
  id bigint generated always as identity primary key,
  maker bigint not null references makers(id) on delete cascade,
  place text not null, title text not null, file bytea not null,
  east real not null, north real not null, turn real not null, size real not null,
  -- waiting, shown or refused. Nobody but its maker sees it until it's shown.
  state text not null default 'waiting',
  hidden boolean not null default false,
  at timestamptz not null default now()
);
create table if not exists reports (
  kind text not null, target bigint not null, maker bigint not null references makers(id) on delete cascade,
  reason text, at timestamptz not null default now(),
  primary key (kind, target, maker)
);
create unlogged table if not exists limits (
  key text primary key, count integer not null, until timestamptz not null
);
