-- Boletines Pro | Conserva el vínculo aunque el asociado cambie de razón social.
-- Migración sin retrocarga: no crea, edita ni borra fichas ni cambia su historial.
-- Si ya hay fichas reales o una ficha de prueba coincide con el directorio, no se aplica.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '20s';
lock table public.asociados, public.boletines, public.autoconsumos, public.expedientes in share row exclusive mode;

do $$
begin
  if exists (
    select 1
    from (
      select 'B' as modulo, referencia, empresa from public.boletines
      union all select 'A', referencia, empresa from public.autoconsumos
      union all select 'E', referencia, empresa from public.expedientes
    ) fichas
    where referencia is null
       or referencia !~ ('^PRUEBA-' || modulo || '(0[1-9]|1[0-9]|20)$')
       or exists (
         select 1 from public.asociados a
         where btrim(a.nombre) <> '' and lower(btrim(a.nombre)) = lower(btrim(fichas.empresa))
       )
  ) then
    raise exception 'Boletines Pro: hay fichas fuera del lote PRUEBA esperado o ya hay coincidencias con Asociados. No se ha aplicado la migración.';
  end if;
end;
$$;

alter table public.boletines add column asociado_id uuid references public.asociados(id) on delete set null;
alter table public.autoconsumos add column asociado_id uuid references public.asociados(id) on delete set null;
alter table public.expedientes add column asociado_id uuid references public.asociados(id) on delete set null;

-- Conserva el nombre histórico. Las altas o los cambios de empresa posteriores al
-- despliegue enlazan solo si hay una coincidencia exacta y única con el directorio.
create function public.bp_vincular_asociado()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.empresa is not distinct from old.empresa then
      return new;
    end if;
  end if;

  select case when count(*) = 1 then (array_agg(a.id))[1] else null end
  into new.asociado_id
  from public.asociados a
  where lower(btrim(a.nombre)) = lower(btrim(new.empresa))
    and btrim(new.empresa) <> '';
  return new;
end;
$$;

create index boletines_asociado_id_idx on public.boletines (asociado_id);
create index autoconsumos_asociado_id_idx on public.autoconsumos (asociado_id);
create index expedientes_asociado_id_idx on public.expedientes (asociado_id);
create trigger bp_vincular_asociado before insert or update of empresa on public.boletines for each row execute function public.bp_vincular_asociado();
create trigger bp_vincular_asociado before insert or update of empresa on public.autoconsumos for each row execute function public.bp_vincular_asociado();
create trigger bp_vincular_asociado before insert or update of empresa on public.expedientes for each row execute function public.bp_vincular_asociado();
commit;
