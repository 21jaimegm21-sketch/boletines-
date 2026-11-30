-- Boletines Pro: registrar quién creó cada boletín.
-- Ejecutar una sola vez en Supabase > SQL Editor.
-- No borra ni modifica los boletines existentes.

alter table public.boletines
  add column if not exists creado_por uuid references auth.users(id) on delete set null;

create index if not exists boletines_creado_por_idx
  on public.boletines (creado_por);

-- Los boletines nuevos guardarán automáticamente el usuario autenticado
-- desde la aplicación. Los antiguos quedarán como "No registrado".
