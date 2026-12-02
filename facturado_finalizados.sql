-- Estado de facturación para registros finalizados en los tres módulos.
-- Valores permitidos desde la aplicación:
-- yes = ✓ Sí; no = ✕ No; na = — No aplica; pending = ? Pendiente.

ALTER TABLE public.boletines
  ADD COLUMN IF NOT EXISTS facturado text NOT NULL DEFAULT 'pending';

ALTER TABLE public.autoconsumos
  ADD COLUMN IF NOT EXISTS facturado text NOT NULL DEFAULT 'pending';

ALTER TABLE public.expedientes
  ADD COLUMN IF NOT EXISTS facturado text NOT NULL DEFAULT 'pending';
