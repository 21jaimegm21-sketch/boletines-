-- Boletines Pro: permitir que cada trabajador registre su nombre visible.
-- Ejecutar en Supabase > SQL Editor antes de publicar la versión corregida.
-- La tabla esperada es public.profiles(id uuid, full_name text).

alter table public.profiles enable row level security;

drop policy if exists bp_profiles_insert_self on public.profiles;
create policy bp_profiles_insert_self on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists bp_profiles_update_self on public.profiles;
create policy bp_profiles_update_self on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists bp_profiles_select on public.profiles;
create policy bp_profiles_select on public.profiles
  for select to authenticated using (true);
