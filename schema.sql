-- BOLETINES PRO · esquema compartido Supabase
-- Ejecutar TODO este archivo una sola vez en Supabase > SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.team_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);
create or replace function public.sync_team_profile()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.team_profiles(id,email) values(new.id,coalesce(new.email,''))
  on conflict(id) do update set email=excluded.email;
  return new;
end; $$;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert or update of email on auth.users
for each row execute function public.sync_team_profile();
insert into public.team_profiles(id,email) select id,coalesce(email,'') from auth.users
on conflict(id) do update set email=excluded.email;

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(), name text not null unique,
  created_at timestamptz not null default now(), created_by uuid references auth.users(id)
);
create table if not exists public.bulletins (
  id uuid primary key default gen_random_uuid(), number text not null unique,
  status text not null default 'Para preparar' check(status in ('Para preparar','Revisar','Para tramitar','En trámite','Facturación')),
  company text not null, client text not null, installation_type text, bulletin_date date,
  address text, document_reference text, document_url text, notes text,
  prepared_by uuid references auth.users(id), reviewed_by uuid references auth.users(id),
  claimed_by uuid references auth.users(id), claimed_at timestamptz,
  created_by uuid references auth.users(id), updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.bulletin_activity (
  id bigint generated always as identity primary key,
  bulletin_id uuid not null references public.bulletins(id) on delete cascade,
  actor_id uuid references auth.users(id), action text not null,
  from_status text, to_status text, details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.bulletin_comments (
  id bigint generated always as identity primary key,
  bulletin_id uuid not null references public.bulletins(id) on delete cascade,
  actor_id uuid not null references auth.users(id), body text not null check(length(trim(body))>0),
  created_at timestamptz not null default now()
);
create index if not exists bulletins_status_idx on public.bulletins(status);
create index if not exists bulletins_claimed_by_idx on public.bulletins(claimed_by);
create index if not exists activity_bulletin_idx on public.bulletin_activity(bulletin_id,created_at desc);
create index if not exists comments_bulletin_idx on public.bulletin_comments(bulletin_id,created_at desc);

alter table public.team_profiles enable row level security;
alter table public.companies enable row level security;
alter table public.bulletins enable row level security;
alter table public.bulletin_activity enable row level security;
alter table public.bulletin_comments enable row level security;

drop policy if exists team_profiles_read on public.team_profiles;
create policy team_profiles_read on public.team_profiles for select to authenticated using(true);
drop policy if exists companies_read on public.companies;
create policy companies_read on public.companies for select to authenticated using(true);
drop policy if exists companies_insert on public.companies;
create policy companies_insert on public.companies for insert to authenticated with check(true);
drop policy if exists companies_update on public.companies;
create policy companies_update on public.companies for update to authenticated using(true) with check(true);
drop policy if exists bulletins_read on public.bulletins;
create policy bulletins_read on public.bulletins for select to authenticated using(true);
drop policy if exists bulletins_insert on public.bulletins;
create policy bulletins_insert on public.bulletins for insert to authenticated with check(true);
drop policy if exists bulletins_update on public.bulletins;
create policy bulletins_update on public.bulletins for update to authenticated using(true) with check(true);
drop policy if exists activity_read on public.bulletin_activity;
create policy activity_read on public.bulletin_activity for select to authenticated using(true);
drop policy if exists activity_insert on public.bulletin_activity;
create policy activity_insert on public.bulletin_activity for insert to authenticated with check(auth.uid()=actor_id);
drop policy if exists comments_read on public.bulletin_comments;
create policy comments_read on public.bulletin_comments for select to authenticated using(true);
drop policy if exists comments_insert on public.bulletin_comments;
create policy comments_insert on public.bulletin_comments for insert to authenticated with check(auth.uid()=actor_id);

-- Solo una persona puede recoger el boletín; la actualización es atómica.
create or replace function public.claim_bulletin(p_bulletin_id uuid)
returns public.bulletins language plpgsql security invoker set search_path=public as $$
declare result public.bulletins;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  update public.bulletins set status='En trámite',claimed_by=auth.uid(),claimed_at=now(),updated_by=auth.uid(),updated_at=now()
   where id=p_bulletin_id and status='Para tramitar' and claimed_by is null returning * into result;
  if result.id is null then raise exception 'Este boletín ya no está disponible. Actualiza la lista.'; end if;
  insert into public.bulletin_activity(bulletin_id,actor_id,action,from_status,to_status)
  values(p_bulletin_id,auth.uid(),'Boletín recogido','Para tramitar','En trámite');
  return result;
end; $$;
grant execute on function public.claim_bulletin(uuid) to authenticated;

-- El responsable que lo ha recogido puede pasarlo a facturación.
create or replace function public.move_to_billing(p_bulletin_id uuid)
returns public.bulletins language plpgsql security invoker set search_path=public as $$
declare result public.bulletins;
begin
  update public.bulletins set status='Facturación',updated_by=auth.uid(),updated_at=now()
   where id=p_bulletin_id and status='En trámite' and claimed_by=auth.uid() returning * into result;
  if result.id is null then raise exception 'Solo el trabajador que tiene el boletín puede enviarlo a Facturación.'; end if;
  insert into public.bulletin_activity(bulletin_id,actor_id,action,from_status,to_status)
  values(p_bulletin_id,auth.uid(),'Enviado a Facturación','En trámite','Facturación');
  return result;
end; $$;
grant execute on function public.move_to_billing(uuid) to authenticated;

create or replace function public.log_bulletin_changes()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  new.updated_at=now();
  if old.status is distinct from new.status or old.claimed_by is distinct from new.claimed_by then
    insert into public.bulletin_activity(bulletin_id,actor_id,action,from_status,to_status,details)
    values(new.id,auth.uid(),'Cambio de expediente',old.status,new.status,
      jsonb_build_object('old_claimed_by',old.claimed_by,'new_claimed_by',new.claimed_by));
  end if;
  return new;
end; $$;
drop trigger if exists bulletin_change_log on public.bulletins;
create trigger bulletin_change_log before update on public.bulletins for each row execute function public.log_bulletin_changes();

-- Realtime para cambios en boletines y comentarios.
do $$ begin
  alter publication supabase_realtime add table public.bulletins;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.bulletin_comments;
exception when duplicate_object then null; when undefined_object then null; end $$;
