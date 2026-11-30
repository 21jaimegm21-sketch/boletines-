-- Boletines Pro: directorio independiente de asociados.
-- Ejecutar una sola vez en Supabase > SQL Editor > New query.

create table if not exists public.asociados (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists asociados_nombre_ci_unique
  on public.asociados (lower(trim(nombre)));

alter table public.asociados enable row level security;

drop policy if exists bp_asociados_select on public.asociados;
create policy bp_asociados_select
  on public.asociados for select to authenticated
  using (true);

drop policy if exists bp_asociados_insert on public.asociados;
create policy bp_asociados_insert
  on public.asociados for insert to authenticated
  with check (created_by = auth.uid());

-- Importa al directorio los asociados/empresas que ya aparecen en boletines,
-- evitando duplicados. Los clientes permanecen solo como dato de cada boletín.
insert into public.asociados (nombre)
select distinct trim(empresa)
from public.boletines
where empresa is not null and trim(empresa) <> ''
on conflict do nothing;

-- Actualizaciones en tiempo real del directorio.
do $$ begin
  alter publication supabase_realtime add table public.asociados;
exception when duplicate_object then null;
when others then raise notice 'No se pudo añadir asociados a Realtime: %', SQLERRM;
end $$;
