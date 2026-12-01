-- Boletines Pro: guardar el nombre visible de cada trabajador.
-- Ejecutar una sola vez en Supabase > SQL Editor.
-- Sincroniza auth.users.raw_user_meta_data.full_name con profiles.full_name.

create or replace function public.bp_sync_profile_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  display_name text;
begin
  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), '')
  );

  if display_name is not null then
    insert into public.profiles (id, full_name)
    values (new.id, display_name)
    on conflict (id) do update
      set full_name = excluded.full_name;
  end if;
  return new;
end;
$$;

drop trigger if exists bp_sync_profile_name on auth.users;
create trigger bp_sync_profile_name
after insert or update of raw_user_meta_data, email on auth.users
for each row execute function public.bp_sync_profile_name();

-- Completa perfiles que ya existían antes de instalar el trigger.
insert into public.profiles (id, full_name)
select u.id,
       coalesce(nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
                nullif(trim(u.raw_user_meta_data->>'name'), ''),
                nullif(split_part(coalesce(u.email, ''), '@', 1), ''))
from auth.users u
where coalesce(nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
               nullif(trim(u.raw_user_meta_data->>'name'), ''),
               nullif(split_part(coalesce(u.email, ''), '@', 1), '')) is not null
on conflict (id) do nothing;
