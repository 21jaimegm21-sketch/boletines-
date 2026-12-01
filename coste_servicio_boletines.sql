-- Boletines Pro: campo Coste servicio para boletines en Facturación y Finalizados
ALTER TABLE public.boletines
ADD COLUMN IF NOT EXISTS coste_servicio text;

ALTER TABLE public.boletines
DROP CONSTRAINT IF EXISTS boletines_coste_servicio_check;

ALTER TABLE public.boletines
ADD CONSTRAINT boletines_coste_servicio_check
CHECK (coste_servicio IS NULL OR coste_servicio IN (
  'BTPROYECTO Tramitación inst. BT con proyecto (no incluido)',
  'C01 Baja instalación',
  'C01 Cambio de titular instalacion',
  'C01 Modificación de CUPS',
  'C01 Modificación de registro previo',
  'EDIF parte fija',
  'EDIF 3-5 Hasta 5 viviendas (precio por vivienda)',
  'EDIF6… A partir de la 6 vivienda (precio por vivienda)',
  'EDIFME 3-5 Hasta 5 viviendas (precio por vivienda)',
  'EDIFME6… A partir de la 6 vivienda (precio por vivienda)',
  'EDIFMEMO Parte fija',
  'I01 Sin preparación de memoria',
  'M02 Con preparación de memoria',
  'NO FACTURAR'
));
