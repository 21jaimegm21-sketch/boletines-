-- Boletines Pro: perfiles de trabajadores y nombres visibles.
-- Ejecutar en Supabase > SQL Editor antes de publicar la versión.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists full_name text not null default '';
alter table public.profiles enable row level security;
grant select, insert, update on public.profiles to authenticated;

drop policy if exists bp_profiles_select on public.profiles;
create policy bp_profiles_select on public.profiles
  for select to authenticated using (true);

drop policy if exists bp_profiles_insert_self on public.profiles;
create policy bp_profiles_insert_self on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists bp_profiles_update_self on public.profiles;
create policy bp_profiles_update_self on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
