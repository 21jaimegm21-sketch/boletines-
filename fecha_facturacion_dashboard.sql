-- Boletines Pro: fecha manual para contabilizar facturación/finalización en el Dashboard.
-- Ejecutar una sola vez en Supabase > SQL Editor.
alter table public.boletines
  add column if not exists fecha_facturacion timestamptz;

alter table public.autoconsumos
  add column if not exists fecha_facturacion timestamptz;

alter table public.expedientes
  add column if not exists fecha_facturacion timestamptz;
