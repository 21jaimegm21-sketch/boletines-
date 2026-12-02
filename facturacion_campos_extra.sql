-- Campos adicionales para la vista de facturación en los tres módulos.
-- La fecha_tramitacion y peticion ya se añadieron en el paso anterior.

ALTER TABLE public.boletines
  ADD COLUMN IF NOT EXISTS registro text,
  ADD COLUMN IF NOT EXISTS expediente text,
  ADD COLUMN IF NOT EXISTS enviado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notas_facturacion text;

ALTER TABLE public.autoconsumos
  ADD COLUMN IF NOT EXISTS registro text,
  ADD COLUMN IF NOT EXISTS expediente text,
  ADD COLUMN IF NOT EXISTS enviado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS coste_servicio text,
  ADD COLUMN IF NOT EXISTS notas_facturacion text;

ALTER TABLE public.expedientes
  ADD COLUMN IF NOT EXISTS registro text,
  ADD COLUMN IF NOT EXISTS expediente text,
  ADD COLUMN IF NOT EXISTS enviado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS coste_servicio text,
  ADD COLUMN IF NOT EXISTS notas_facturacion text;
