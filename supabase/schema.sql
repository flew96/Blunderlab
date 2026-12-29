-- Blunderlab: партии и прогресс пользователей.
-- Выполнить один раз: Supabase → SQL Editor → вставить → Run.
begin;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.games (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  entry jsonb not null,
  pgn text not null,
  evals jsonb not null,
  lines jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  -- Ограничения размера: ключ сайта публичный, и без них один человек мог бы занять всю базу.
  constraint games_id_size check (char_length(id) between 1 and 32),
  constraint games_entry_size check (octet_length(entry::text) <= 4000),
  constraint games_pgn_size check (octet_length(pgn) <= 50000),
  constraint games_evals_size check (octet_length(evals::text) <= 150000),
  constraint games_lines_size check (octet_length(lines::text) <= 50000)
);

-- Каждый видит и меняет только свои партии.
alter table public.games enable row level security;

create policy "own games: read" on public.games for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own games: add" on public.games for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own games: change" on public.games for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own games: delete" on public.games for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.games from anon, authenticated;
grant select, insert, update, delete on public.games to authenticated;

create function private.touch_game() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

create trigger touch_game before insert or update on public.games
  for each row execute function private.touch_game();

create function private.limit_games() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Повторное сохранение уже известной партии проходит и при полном списке.
  if not exists (select 1 from public.games g where g.user_id = new.user_id and g.id = new.id)
     and (select count(*) from public.games g where g.user_id = new.user_id) >= 500 then
    raise exception 'games_limit';
  end if;
  return new;
end $$;

create trigger limit_games before insert on public.games
  for each row execute function private.limit_games();

-- Прогресс тренировок: дебюты и задачи. В старую базу его добавляет progress.sql.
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

-- Удаление собственного аккаунта. Партии удаляются вместе с ним.
create function private.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function private.delete_account() from public;
grant execute on function private.delete_account() to authenticated;

create function public.delete_account() returns void
language sql security invoker set search_path = '' as $$ select private.delete_account() $$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;

commit;
