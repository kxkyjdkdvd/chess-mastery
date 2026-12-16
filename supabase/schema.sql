-- CHESS MASTERY: private per-user training storage
-- Run this once in Supabase Dashboard -> SQL Editor.
-- Every signed-in user can access only their own row.

create table if not exists public.user_training_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  training_data jsonb not null default '{}'::jsonb,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_training_data enable row level security;

drop policy if exists "Users can read their own training data" on public.user_training_data;
create policy "Users can read their own training data"
  on public.user_training_data for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own training data" on public.user_training_data;
create policy "Users can insert their own training data"
  on public.user_training_data for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own training data" on public.user_training_data;
create policy "Users can update their own training data"
  on public.user_training_data for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own training data" on public.user_training_data;
create policy "Users can delete their own training data"
  on public.user_training_data for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.user_training_data to authenticated;

create or replace function public.set_user_training_data_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_user_training_data_updated_at on public.user_training_data;
create trigger set_user_training_data_updated_at
before update on public.user_training_data
for each row execute function public.set_user_training_data_updated_at();
