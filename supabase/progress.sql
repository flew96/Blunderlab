-- Blunderlab: прогресс тренировок (дебюты и задачи).
-- Для баз, созданных до появления этой таблицы. В новых она уже есть в schema.sql.
-- Выполнить один раз: Supabase → SQL Editor → вставить → Run.
begin;

create table public.progress (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- {"w e4 c5 Nf3": {"level": 2, "due": …, "at": …}, "p 1abc 24": {…}}
  marks jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  constraint progress_marks_size check (octet_length(marks::text) <= 1000000)
);

-- Каждый видит и меняет только свой прогресс.
alter table public.progress enable row level security;

create policy "own progress: read" on public.progress for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own progress: add" on public.progress for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own progress: change" on public.progress for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.progress from anon, authenticated;
grant select, insert, update on public.progress to authenticated;

create trigger touch_progress before insert or update on public.progress
  for each row execute function private.touch_game();

commit;
