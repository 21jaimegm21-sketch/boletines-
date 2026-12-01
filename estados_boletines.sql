-- Boletines Pro: estados ampliados y normalización de estados anteriores.
-- Ejecutar una sola vez en Supabase > SQL Editor antes de publicar esta versión.
-- No elimina boletines ni historial; solo actualiza el texto del estado.

update public.boletines set estado = case
  when estado = 'Para preparar' then '1. Preparar'
  when estado = 'En preparación' then '2. En preparación'
  when estado = 'Revisar' then '3. Revisar'
  when estado = 'Para tramitar' then '4. Para tramitar'
  when estado = 'En trámite' then '5. En trámite'
  when estado = 'Facturación' then '6. Facturación'
  when estado in ('Finalizado', 'Finalizados', 'Completado', 'Completados') then '7. Finalizados'
  else estado
end
where estado in (
  'Para preparar', 'En preparación', 'Revisar', 'Para tramitar',
  'En trámite', 'Facturación', 'Finalizado', 'Finalizados',
  'Completado', 'Completados'
);
