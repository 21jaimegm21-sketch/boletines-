-- Asegurar que los comentarios de los tres módulos se reciben en tiempo real.
-- No borra comentarios ni modifica las tablas existentes.

GRANT SELECT, INSERT ON public.comentarios TO authenticated;
GRANT SELECT, INSERT ON public.comentarios_autoconsumos TO authenticated;
GRANT SELECT, INSERT ON public.comentarios_expedientes TO authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.comentarios;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.comentarios_autoconsumos;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.comentarios_expedientes;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
