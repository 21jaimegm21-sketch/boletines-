-- Campos para seguimiento de tramitación y petición en los tres módulos
ALTER TABLE public.boletines
  ADD COLUMN IF NOT EXISTS fecha_tramitacion date,
  ADD COLUMN IF NOT EXISTS peticion text;

ALTER TABLE public.autoconsumos
  ADD COLUMN IF NOT EXISTS fecha_tramitacion date,
  ADD COLUMN IF NOT EXISTS peticion text;

ALTER TABLE public.expedientes
  ADD COLUMN IF NOT EXISTS fecha_tramitacion date,
  ADD COLUMN IF NOT EXISTS peticion text;
