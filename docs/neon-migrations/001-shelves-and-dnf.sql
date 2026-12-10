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
-- Paste it into the Neon SQL editor and run it AS IT IS. There is nothing to
-- fill in: the owner's id is read from the database itself - from the books it
-- already owns - and checked against the id the books' write policy is pinned
-- to, so the new table cannot end up owned by anyone else. An earlier version
-- of this file asked for the id to be pasted in by hand, and a missed
-- placeholder aborted the whole transaction with nothing but "ROLLBACK" to say
-- why.
--
-- Safe to re-run: every statement is idempotent, and it all runs in one
-- transaction, so a failure part way through leaves nothing half applied. If a
-- run does fail, the FIRST error is the one that matters; everything after it
-- just says the transaction was aborted.

begin;

-- ---------------------------------------------------------------------------
-- books: the new status, and the shelves a book is on
-- ---------------------------------------------------------------------------

-- Postgres has no "alter constraint ... check", so the old status check is
-- dropped and added back wider. Found by what it checks rather than assumed by
-- name: if it were named anything but `books_status_check`, dropping by name
-- would quietly keep the old one, and it would go on refusing 'dnf'.
do $$
declare constraint_name text;
begin
  for constraint_name in
    select conname from pg_constraint
    where conrelid = 'books'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table books drop constraint %I', constraint_name);
  end loop;
end $$;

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

-- The writer's id by default, so the app never sends it.
alter table shelves alter column owner_id set default auth.user_id();

-- Writes pinned to the owner's literal id, exactly as `books` is. The id comes
-- from the books table, and the migration refuses to go on unless there is
-- exactly one owner there AND the books' own write policy names that same id.
do $$
declare
  owners integer;
  book_owner text;
begin
  select count(distinct owner_id), min(owner_id) into owners, book_owner from books;
  if owners <> 1 then
    raise exception
      'Expected the books to have exactly one owner, found %. Not guessing whose library this is.',
      owners;
  end if;

  if not exists (
    select 1 from pg_policies
    where tablename = 'books'
      and policyname = 'books_owner_write'
      and coalesce(qual, '') like '%' || book_owner || '%'
  ) then
    raise exception
      'The books write policy is not pinned to the owner of the books. Check step 2 of neon-schema.sql was run.';
  end if;

  execute 'drop policy if exists shelves_owner_write on shelves';
  execute format(
    'create policy shelves_owner_write on shelves for all to authenticated using (owner_id = %L) with check (owner_id = %L)',
    book_owner,
    book_owner
  );
end $$;

-- Asks a PostgREST-style API to re-read the schema now rather than when its
-- cache next expires. Nothing happens if nothing is listening.
notify pgrst, 'reload schema';

commit;

-- ---------------------------------------------------------------------------
-- Verify: one result, every check true.
-- ---------------------------------------------------------------------------

select
  (select pg_get_constraintdef(oid) ilike '%dnf%'
     from pg_constraint
     where conrelid = 'books'::regclass and conname = 'books_status_check')
    as status_accepts_dnf,
  (select count(*) = 1
     from pg_constraint
     where conrelid = 'books'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%status%')
    as one_status_check,
  exists (select 1 from information_schema.columns
          where table_name = 'books' and column_name = 'shelf_ids')
    as books_have_shelf_ids,
  (select bool_and(relrowsecurity) from pg_class
     where relname in ('books', 'suggestions', 'shelves'))
    as row_security_everywhere,
  (select count(*) = 2 from pg_policies where tablename = 'shelves')
    as shelves_have_two_policies,
  (select qual from pg_policies
     where tablename = 'shelves' and policyname = 'shelves_owner_write')
    = (select qual from pg_policies
         where tablename = 'books' and policyname = 'books_owner_write')
    as shelves_pinned_like_books;
