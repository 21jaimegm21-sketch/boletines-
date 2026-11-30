-- Boletines Pro: directorio completo de asociados.
-- Ejecutar en Supabase > SQL Editor. Compatible con la tabla asociados existente.

create table if not exists public.asociados (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Añade los datos de ficha del asociado sin borrar los registros ya existentes.
alter table public.asociados add column if not exists codigo_empresa text;
alter table public.asociados add column if not exists cif_nif text;
alter table public.asociados add column if not exists direccion text;
alter table public.asociados add column if not exists cp text;
alter table public.asociados add column if not exists poblacion text;
alter table public.asociados add column if not exists comarca text;
alter table public.asociados add column if not exists provincia text;
alter table public.asociados add column if not exists telefono_contacto text;
alter table public.asociados add column if not exists correo_electronico text;
alter table public.asociados add column if not exists numero_trabajadores integer;
alter table public.asociados add column if not exists fecha_creacion date;

create unique index if not exists asociados_nombre_ci_unique
  on public.asociados (lower(trim(nombre)));
create unique index if not exists asociados_codigo_empresa_unique
  on public.asociados (lower(trim(codigo_empresa))) where codigo_empresa is not null and trim(codigo_empresa) <> '';
create unique index if not exists asociados_cif_nif_unique
  on public.asociados (upper(trim(cif_nif))) where cif_nif is not null and trim(cif_nif) <> '';

alter table public.asociados enable row level security;

drop policy if exists bp_asociados_select on public.asociados;
create policy bp_asociados_select on public.asociados
  for select to authenticated using (true);

drop policy if exists bp_asociados_insert on public.asociados;
create policy bp_asociados_insert on public.asociados
  for insert to authenticated with check (created_by = auth.uid());

drop policy if exists bp_asociados_delete on public.asociados;
create policy bp_asociados_delete on public.asociados
  for delete to authenticated using (true);

-- Importa nombres de empresas/antiguos asociados presentes en boletines, sin duplicarlos.
insert into public.asociados (nombre)
select distinct trim(empresa)
from public.boletines
where empresa is not null and trim(empresa) <> ''
on conflict do nothing;

-- Habilita sincronización en tiempo real para todos los usuarios conectados.
do $$ begin
  alter publication supabase_realtime add table public.asociados;
exception when duplicate_object then null;
when others then raise notice 'No se pudo añadir asociados a Realtime: %', SQLERRM;
end $$;
