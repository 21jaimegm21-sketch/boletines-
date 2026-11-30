-- Boletines Pro: políticas compatibles con las tablas existentes.
-- Ejecutar solo si la web muestra errores de permisos (RLS).
-- No crea, borra ni modifica columnas ni datos.

alter table public.boletines enable row level security;
alter table public.comentarios enable row level security;
alter table public.historial_boletines enable row level security;
alter table public.profiles enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='boletines' and policyname='bp_boletines_select') then
    create policy bp_boletines_select on public.boletines for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='boletines' and policyname='bp_boletines_insert') then
    create policy bp_boletines_insert on public.boletines for insert to authenticated with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='boletines' and policyname='bp_boletines_update') then
    create policy bp_boletines_update on public.boletines for update to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='comentarios' and policyname='bp_comentarios_select') then
    create policy bp_comentarios_select on public.comentarios for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='comentarios' and policyname='bp_comentarios_insert') then
    create policy bp_comentarios_insert on public.comentarios for insert to authenticated with check (auth.uid() = trabajador_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='historial_boletines' and policyname='bp_historial_select') then
    create policy bp_historial_select on public.historial_boletines for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='historial_boletines' and policyname='bp_historial_insert') then
    create policy bp_historial_insert on public.historial_boletines for insert to authenticated with check (auth.uid() = trabajador_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='profiles' and policyname='bp_profiles_select') then
    create policy bp_profiles_select on public.profiles for select to authenticated using (true);
  end if;
end $$;

-- Realtime: si ya están añadidas, se ignora el duplicado.
do $$ begin
  alter publication supabase_realtime add table public.boletines;
exception when duplicate_object then null; when others then raise notice 'No se pudo añadir boletines a Realtime: %', SQLERRM; end $$;
do $$ begin
  alter publication supabase_realtime add table public.comentarios;
exception when duplicate_object then null; when others then raise notice 'No se pudo añadir comentarios a Realtime: %', SQLERRM; end $$;
do $$ begin
  alter publication supabase_realtime add table public.historial_boletines;
exception when duplicate_object then null; when others then raise notice 'No se pudo añadir historial a Realtime: %', SQLERRM; end $$;
