-- The Stacks, migration 001: the reader's own shelves, and "did not finish".
--
-- For the LIVE database, which was set up from an earlier `neon-schema.sql`.
-- A fresh setup does not need this: the schema file already contains all of it.
--
-- Run it BEFORE deploying the code that uses it. Every book save now sends
-- `shelf_ids`, and a database without that column refuses the whole save.
-- Running it early is safe: the old code never sends the column, it is
-- nullable, and the wider status check accepts everything the old code writes.
--
-- Paste it once into the Neon SQL editor, after replacing every OWNER_ID with
-- the owner's id (`select auth.user_id();` while signed in, or
-- `select id, email from neon_auth.user;`), keeping the single quotes.
--
-- Safe to re-run: every statement is idempotent, and it all runs in one
-- transaction, so a failure part way through leaves nothing half applied.

begin;

-- Refuses to run until the placeholder is replaced, for the same reason as step
-- 2 of the schema file: left as it is, the literal 'OWNER_ID' would become the
-- column default AND the policy comparison, which quietly matches and hands
-- write access to any authenticated user. The concatenation survives a
-- find-and-replace of the placeholder, so the guard cannot be replaced away.
do $$
declare owner_id_value text := 'OWNER_ID';
begin
  if owner_id_value = 'OWNER' || '_ID' then
    raise exception
      'Migration not ready: replace the placeholder with the value of select auth.user_id() first';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- books: the new status, and the shelves a book is on
-- ---------------------------------------------------------------------------

-- Postgres has no "alter constraint ... check", so the inline status check
-- (which it named `books_status_check`) is dropped and added back wider.
alter table books drop constraint if exists books_status_check;
alter table books add constraint books_status_check
  check (status in ('read', 'reading', 'want_to_read', 'dnf'));

-- No foreign key: an array cannot carry one, and the app treats an id with no
-- shelf behind it as absent.
alter table books add column if not exists shelf_ids text[];

-- ---------------------------------------------------------------------------
-- shelves
-- ---------------------------------------------------------------------------

create table if not exists shelves (
  id          text primary key,
  owner_id    text not null,
  name        text not null,
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- The Data API grants `authenticated` the whole public schema, so without RLS
-- this table would be writable by any signed-in user.
alter table shelves enable row level security;

-- Visitors see the same signed sections the owner does.
grant select on shelves to anonymous;
drop policy if exists shelves_public_read on shelves;
create policy shelves_public_read on shelves
  for select to anonymous, authenticated using (true);

-- Spelled out because this table is newer than the Data API's grants. Harmless
-- if they already covered it; the policy below still decides which rows.
grant select, insert, update, delete on shelves to authenticated;

-- The writer's id by default, so the app never sends it; writes pinned to the
-- owner's literal id, exactly as `books` is.
alter table shelves alter column owner_id set default auth.user_id();

drop policy if exists shelves_owner_write on shelves;
create policy shelves_owner_write on shelves
  for all to authenticated
  using (owner_id = 'OWNER_ID')
  with check (owner_id = 'OWNER_ID');

-- Asks a PostgREST-style API to re-read the schema now rather than when its
-- cache next expires. Nothing happens if nothing is listening.
notify pgrst, 'reload schema';

commit;

-- ---------------------------------------------------------------------------
-- Verify
-- ---------------------------------------------------------------------------

-- Must include 'dnf'.
select pg_get_constraintdef(oid) as books_status_check
from pg_constraint
where conrelid = 'books'::regclass and conname = 'books_status_check';

-- Must return one row: shelf_ids, ARRAY.
select column_name, data_type
from information_schema.columns
where table_name = 'books' and column_name = 'shelf_ids';

-- Every row must come back with rowsecurity = true.
select relname as table_name, relrowsecurity as rowsecurity
from pg_class
where relname in ('books', 'suggestions', 'shelves');

-- Two policies, neither of them mentioning the text OWNER_ID.
select policyname, roles, cmd, qual
from pg_policies
where tablename = 'shelves';
