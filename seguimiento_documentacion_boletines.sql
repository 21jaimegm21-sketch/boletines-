-- Boletines Pro: shared checklist for Boletines only. No backfill or changes to existing records.
-- Deploy only after verifying the invite-only project is the Boletines Pro account boundary.
begin;
create table public.documentacion_boletines (
  boletin_id uuid primary key references public.boletines(id) on delete cascade,
  croquis text not null default 'sin_comprobar' check (croquis in ('sin_comprobar','recibido','pendiente')),
  referencia_catastral text not null default 'sin_comprobar' check (referencia_catastral in ('sin_comprobar','recibido','pendiente')),
  esquema_o_foto_cuadro text not null default 'sin_comprobar' check (esquema_o_foto_cuadro in ('sin_comprobar','recibido','pendiente')),
  factura_luz text not null default 'sin_comprobar' check (factura_luz in ('sin_comprobar','recibido','pendiente')),
  version integer not null default 1 check (version > 0),
  actualizado_por uuid default auth.uid(),
  actualizado_en timestamptz not null default now()
);
create function public.bp_documentacion_sello() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.version := old.version + 1;
  new.actualizado_por := auth.uid();
  new.actualizado_en := now();
  return new;
end;
$$;
revoke execute on function public.bp_documentacion_sello() from public, anon, authenticated;
create trigger bp_documentacion_sello before update on public.documentacion_boletines
  for each row execute function public.bp_documentacion_sello();
alter table public.documentacion_boletines enable row level security;
revoke all on public.documentacion_boletines from public, anon, authenticated;
grant select (boletin_id,croquis,referencia_catastral,esquema_o_foto_cuadro,factura_luz,version,actualizado_en)
  on public.documentacion_boletines to authenticated;
grant insert (boletin_id,croquis,referencia_catastral,esquema_o_foto_cuadro,factura_luz),
  update (croquis,referencia_catastral,esquema_o_foto_cuadro,factura_luz)
  on public.documentacion_boletines to authenticated;
-- Require a real signed-in account with visibility of the parent Boletín.
-- No enrollment, change to Auth, or grants to existing tables.
create policy bp_documentacion_read on public.documentacion_boletines
  for select to authenticated using ((select auth.uid()) is not null and ((select auth.jwt())->>'is_anonymous') is distinct from 'true' and exists (select 1 from public.boletines b where b.id = boletin_id));
create policy bp_documentacion_insert on public.documentacion_boletines
  for insert to authenticated with check ((select auth.uid()) is not null and ((select auth.jwt())->>'is_anonymous') is distinct from 'true' and exists (select 1 from public.boletines b where b.id = boletin_id));
create policy bp_documentacion_update on public.documentacion_boletines
  for update to authenticated
  using ((select auth.uid()) is not null and ((select auth.jwt())->>'is_anonymous') is distinct from 'true' and exists (select 1 from public.boletines b where b.id = boletin_id))
  with check ((select auth.uid()) is not null and ((select auth.jwt())->>'is_anonymous') is distinct from 'true' and exists (select 1 from public.boletines b where b.id = boletin_id));
commit;
