-- Boletines Pro: habilitar eliminación de boletines, autoconsumos y expedientes.
-- Ejecutar una sola vez en Supabase > SQL Editor.
-- La aplicación elimina primero comentarios e historial y después el registro principal.
alter table public.boletines enable row level security;
alter table public.comentarios enable row level security;
alter table public.historial_boletines enable row level security;
alter table public.autoconsumos enable row level security;
alter table public.comentarios_autoconsumos enable row level security;
alter table public.historial_autoconsumos enable row level security;
alter table public.expedientes enable row level security;
alter table public.comentarios_expedientes enable row level security;
alter table public.historial_expedientes enable row level security;
drop policy if exists bp_boletines_delete on public.boletines;
create policy bp_boletines_delete on public.boletines for delete to authenticated using (true);
drop policy if exists bp_comentarios_delete on public.comentarios;
create policy bp_comentarios_delete on public.comentarios for delete to authenticated using (true);
drop policy if exists bp_historial_delete on public.historial_boletines;
create policy bp_historial_delete on public.historial_boletines for delete to authenticated using (true);
drop policy if exists bp_autoconsumos_delete on public.autoconsumos;
create policy bp_autoconsumos_delete on public.autoconsumos for delete to authenticated using (true);
drop policy if exists bp_comentarios_autoconsumos_delete on public.comentarios_autoconsumos;
create policy bp_comentarios_autoconsumos_delete on public.comentarios_autoconsumos for delete to authenticated using (true);
drop policy if exists bp_historial_autoconsumos_delete on public.historial_autoconsumos;
create policy bp_historial_autoconsumos_delete on public.historial_autoconsumos for delete to authenticated using (true);
drop policy if exists bp_expedientes_delete on public.expedientes;
create policy bp_expedientes_delete on public.expedientes for delete to authenticated using (true);
drop policy if exists bp_comentarios_expedientes_delete on public.comentarios_expedientes;
create policy bp_comentarios_expedientes_delete on public.comentarios_expedientes for delete to authenticated using (true);
drop policy if exists bp_historial_expedientes_delete on public.historial_expedientes;
create policy bp_historial_expedientes_delete on public.historial_expedientes for delete to authenticated using (true);
grant delete on public.boletines, public.comentarios, public.historial_boletines, public.autoconsumos, public.comentarios_autoconsumos, public.historial_autoconsumos, public.expedientes, public.comentarios_expedientes, public.historial_expedientes to authenticated;
