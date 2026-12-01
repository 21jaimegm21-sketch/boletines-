-- Boletines Pro: módulo independiente de Autoconsumos.
-- Ejecutar una sola vez en Supabase > SQL Editor.
create table if not exists public.autoconsumos (
  id uuid primary key default gen_random_uuid(),
  referencia text not null,
  estado text not null default '1. Preparar'
    check (estado in (
      '0. Falta documentación',
      '1. Preparar',
      '2. Enviado para firmar',
      '3. Para tramitar',
      '4. En trámite',
      '5. Facturación',
      '6. Finalizados'
    )),
  empresa text not null,
  cliente text not null,
  tipo_instalacion text,
  fecha date,
  direccion_instalacion text,
  ruta_documental text,
  documento_url text,
  observaciones text,
  creado_por uuid references auth.users(id) on delete set null,
  preparado_por uuid references auth.users(id) on delete set null,
  revisado_por uuid references auth.users(id) on delete set null,
  trabajador_asignado uuid references auth.users(id) on delete set null,
  fecha_asignacion timestamptz,
  fecha_facturacion timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists autoconsumos_estado_idx on public.autoconsumos(estado);
create index if not exists autoconsumos_updated_idx on public.autoconsumos(updated_at desc);

create table if not exists public.comentarios_autoconsumos (
  id uuid primary key default gen_random_uuid(),
  autoconsumo_id uuid not null references public.autoconsumos(id) on delete cascade,
  trabajador_id uuid references auth.users(id) on delete set null,
  comentario text not null,
  created_at timestamptz not null default now()
);
create index if not exists comentarios_autoconsumos_id_idx on public.comentarios_autoconsumos(autoconsumo_id,created_at desc);

create table if not exists public.historial_autoconsumos (
  id uuid primary key default gen_random_uuid(),
  autoconsumo_id uuid not null references public.autoconsumos(id) on delete cascade,
  trabajador_id uuid references auth.users(id) on delete set null,
  accion text not null,
  estado_anterior text,
  estado_nuevo text,
  created_at timestamptz not null default now()
);
create index if not exists historial_autoconsumos_id_idx on public.historial_autoconsumos(autoconsumo_id,created_at desc);

alter table public.autoconsumos enable row level security;
alter table public.comentarios_autoconsumos enable row level security;
alter table public.historial_autoconsumos enable row level security;

drop policy if exists bp_autoconsumos_select on public.autoconsumos;
create policy bp_autoconsumos_select on public.autoconsumos for select to authenticated using (true);
drop policy if exists bp_autoconsumos_insert on public.autoconsumos;
create policy bp_autoconsumos_insert on public.autoconsumos for insert to authenticated with check (true);
drop policy if exists bp_autoconsumos_update on public.autoconsumos;
create policy bp_autoconsumos_update on public.autoconsumos for update to authenticated using (true) with check (true);

drop policy if exists bp_comentarios_autoconsumos_select on public.comentarios_autoconsumos;
create policy bp_comentarios_autoconsumos_select on public.comentarios_autoconsumos for select to authenticated using (true);
drop policy if exists bp_comentarios_autoconsumos_insert on public.comentarios_autoconsumos;
create policy bp_comentarios_autoconsumos_insert on public.comentarios_autoconsumos for insert to authenticated with check (auth.uid() = trabajador_id);

drop policy if exists bp_historial_autoconsumos_select on public.historial_autoconsumos;
create policy bp_historial_autoconsumos_select on public.historial_autoconsumos for select to authenticated using (true);
drop policy if exists bp_historial_autoconsumos_insert on public.historial_autoconsumos;
create policy bp_historial_autoconsumos_insert on public.historial_autoconsumos for insert to authenticated with check (auth.uid() = trabajador_id);

grant select,insert,update on public.autoconsumos to authenticated;
grant select,insert on public.comentarios_autoconsumos to authenticated;
grant select,insert on public.historial_autoconsumos to authenticated;

do $$ begin alter publication supabase_realtime add table public.autoconsumos;
exception when duplicate_object then null; when others then raise notice 'No se pudo añadir autoconsumos a Realtime: %', SQLERRM; end $$;
do $$ begin alter publication supabase_realtime add table public.comentarios_autoconsumos;
exception when duplicate_object then null; when others then raise notice 'No se pudo añadir comentarios_autoconsumos a Realtime: %', SQLERRM; end $$;
do $$ begin alter publication supabase_realtime add table public.historial_autoconsumos;
exception when duplicate_object then null; when others then raise notice 'No se pudo añadir historial_autoconsumos a Realtime: %', SQLERRM; end $$;
