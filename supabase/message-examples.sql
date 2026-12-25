-- "Train Bot" examples for the Laluna Assistant extension (guest message replies).
-- Run once in Supabase: SQL Editor -> New query -> paste all of this -> Run.
--
-- The extension uses the project's publishable (anon) key, so it can only do what the policies
-- below allow: add examples and read the active ones. It cannot change or delete them, and it
-- cannot see any other table. To fix a bad example, edit it in the Table Editor, or untick
-- `active` to stop the bot using it.

create table if not exists public.message_examples (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  question    text not null check (char_length(question) between 3 and 2000),  -- the guest's question, made general
  answer      text not null check (char_length(answer) between 3 and 4000),    -- the reply staff approved, made general
  created_by  text check (char_length(created_by) <= 100),                     -- the name typed in the panel
  active      boolean not null default true                                    -- false = the bot ignores it
);

alter table public.message_examples enable row level security;

revoke all on public.message_examples from anon, authenticated;
grant select, insert on public.message_examples to anon;

drop policy if exists "extension reads active examples" on public.message_examples;
create policy "extension reads active examples" on public.message_examples
  for select to anon using (active);

drop policy if exists "extension adds examples" on public.message_examples;
create policy "extension adds examples" on public.message_examples
  for insert to anon with check (active);

-- Check: other tables in this project that someone with the publishable key might reach, because
-- row level security is off or a policy lets the public (anon) role in. This should return no
-- rows. If it lists any, check them before putting the key in the extension.
select tablename as "table", 'row level security is off' as problem
from pg_tables
where schemaname = 'public' and not rowsecurity
union all
select tablename, 'policy open to the public: ' || policyname
from pg_policies
where schemaname = 'public' and tablename <> 'message_examples' and roles && array['anon', 'public']::name[];
