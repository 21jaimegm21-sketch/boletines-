-- Campos opcionales. No cambia registros, políticas ni permisos existentes.
alter table public.boletines
  add column if not exists cups text,
  add column if not exists titular_suministro text,
  add column if not exists potencia_contratada text;
notify pgrst, 'reload schema';
