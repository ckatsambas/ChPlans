-- ChPlans database setup. Paste all of this into Supabase → SQL Editor → New query → Run.
-- Safe to run more than once.

create table if not exists public.fixed_blocks (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null,
  days        smallint[] not null default '{}',   -- 0 = Monday … 6 = Sunday
  start_time  text not null,                       -- "HH:MM"
  end_time    text not null,
  color       text not null default 'blue',
  tag         text,
  deleted     boolean not null default false,
  updated_at  timestamptz not null default now()
);

create table if not exists public.todos (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null,
  notes       text,
  tag         text not null default 'OTHER',
  priority    smallint not null default 2 check (priority between 1 and 3),  -- 1 low, 2 medium, 3 high
  work_date   date,
  deadline    date,
  done        boolean not null default false,
  done_at     timestamptz,
  created_at  timestamptz not null default now(),
  deleted     boolean not null default false,
  updated_at  timestamptz not null default now(),
  constraint todos_has_a_date check (work_date is not null or deadline is not null)
);

create index if not exists fixed_blocks_user_idx on public.fixed_blocks (user_id);
create index if not exists todos_user_idx on public.todos (user_id);

-- Only you can see and change your own rows.
alter table public.fixed_blocks enable row level security;
alter table public.todos enable row level security;

drop policy if exists "own blocks" on public.fixed_blocks;
create policy "own blocks" on public.fixed_blocks
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own todos" on public.todos;
create policy "own todos" on public.todos
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- v2: tags on to-dos (adds the column if you ran an older version of this file)
alter table public.todos add column if not exists tag text not null default 'OTHER';

-- v3: morning summary. Each device that turns it on is stored here.
create table if not exists public.push_subscriptions (
  endpoint     text primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh       text not null,
  auth         text not null,
  notify_time  text not null default '08:30',
  tz           text not null default 'Europe/Athens',
  last_sent    date,
  created_at   timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "own subscriptions" on public.push_subscriptions;
create policy "own subscriptions" on public.push_subscriptions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
