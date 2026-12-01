-- Boletines Pro: módulo independiente de Expedientes
-- Ejecutar una sola vez en Supabase > SQL Editor.

create table if not exists public.expedientes (
  id uuid primary key default gen_random_uuid(),
  referencia text not null,
  estado text not null default '1. Pdte. apertura'
    check (estado in (
      '0. Falta documentación',
      '1. Pdte. apertura',
      '2. Pdte. condiciones técnico-económicas',
      '3. Condiciones con pago',
      '4. Condiciones sin pago',
      '5. Fotos T.H. instalador',
      '6. Enviado a CRD',
      '7. Falta boletín obras',
      '8. Boletín obras subidas',
      '9. Finalizado',
      '10. Facturar'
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

create index if not exists expedientes_estado_idx on public.expedientes(estado);
create index if not exists expedientes_updated_idx on public.expedientes(updated_at desc);

create table if not exists public.comentarios_expedientes (
  id uuid primary key default gen_random_uuid(),
  expediente_id uuid not null references public.expedientes(id) on delete cascade,
  trabajador_id uuid references auth.users(id) on delete set null,
  comentario text not null,
  created_at timestamptz not null default now()
);
create index if not exists comentarios_expedientes_id_idx
  on public.comentarios_expedientes(expediente_id, created_at desc);

create table if not exists public.historial_expedientes (
  id uuid primary key default gen_random_uuid(),
  expediente_id uuid not null references public.expedientes(id) on delete cascade,
  trabajador_id uuid references auth.users(id) on delete set null,
  accion text not null,
  estado_anterior text,
  estado_nuevo text,
  created_at timestamptz not null default now()
);
create index if not exists historial_expedientes_id_idx
  on public.historial_expedientes(expediente_id, created_at desc);

alter table public.expedientes enable row level security;
alter table public.comentarios_expedientes enable row level security;
alter table public.historial_expedientes enable row level security;

drop policy if exists bp_expedientes_select on public.expedientes;
create policy bp_expedientes_select on public.expedientes
  for select to authenticated using (true);
drop policy if exists bp_expedientes_insert on public.expedientes;
create policy bp_expedientes_insert on public.expedientes
  for insert to authenticated with check (true);
drop policy if exists bp_expedientes_update on public.expedientes;
create policy bp_expedientes_update on public.expedientes
  for update to authenticated using (true) with check (true);

drop policy if exists bp_comentarios_expedientes_select on public.comentarios_expedientes;
create policy bp_comentarios_expedientes_select on public.comentarios_expedientes
  for select to authenticated using (true);
drop policy if exists bp_comentarios_expedientes_insert on public.comentarios_expedientes;
create policy bp_comentarios_expedientes_insert on public.comentarios_expedientes
  for insert to authenticated with check (auth.uid() = trabajador_id);

drop policy if exists bp_historial_expedientes_select on public.historial_expedientes;
create policy bp_historial_expedientes_select on public.historial_expedientes
  for select to authenticated using (true);
drop policy if exists bp_historial_expedientes_insert on public.historial_expedientes;
create policy bp_historial_expedientes_insert on public.historial_expedientes
  for insert to authenticated with check (auth.uid() = trabajador_id);

grant select, insert, update on public.expedientes to authenticated;
grant select, insert on public.comentarios_expedientes to authenticated;
grant select, insert on public.historial_expedientes to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.expedientes;
exception when duplicate_object then null;
when others then raise notice 'Realtime expedientes: %', SQLERRM;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.comentarios_expedientes;
exception when duplicate_object then null;
when others then raise notice 'Realtime comentarios expedientes: %', SQLERRM;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.historial_expedientes;
exception when duplicate_object then null;
when others then raise notice 'Realtime historial expedientes: %', SQLERRM;
end $$;
