-- APLICAR PRIMERO SOLO EN COPIA AISLADA. No crea expedientes ni asigna acceso por defecto.
BEGIN;
CREATE TABLE public.mtd_pack_acceso (
  worker uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  puede_editar boolean NOT NULL DEFAULT false,
  puede_usar_estilo boolean NOT NULL DEFAULT false
);
ALTER TABLE public.mtd_pack_acceso ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mtd_pack_acceso FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.mtd_pack_permiso(p_accion text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.mtd_pack_acceso a WHERE a.worker=auth.uid() AND CASE p_accion WHEN 'leer' THEN true WHEN 'editar' THEN a.puede_editar WHEN 'estilo' THEN a.puede_usar_estilo ELSE false END);
$$;
REVOKE ALL ON FUNCTION public.mtd_pack_permiso(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mtd_pack_permiso(text) TO authenticated;
DO $do$
DECLARE tipo text;
BEGIN
 SELECT format_type(atttypid,atttypmod) INTO STRICT tipo FROM pg_attribute WHERE attrelid='public.boletines'::regclass AND attname='id' AND NOT attisdropped;
 EXECUTE format('CREATE TABLE public.mtd_packs (boletin_id %s PRIMARY KEY REFERENCES public.boletines(id) ON DELETE CASCADE, pack jsonb NOT NULL, revision integer NOT NULL DEFAULT 1 CHECK (revision > 0), actualizado_en timestamptz NOT NULL DEFAULT now(), actualizado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL)',tipo);
END
$do$;
ALTER TABLE public.mtd_packs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mtd_packs FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.mtd_packs TO authenticated;
GRANT INSERT(boletin_id,pack), UPDATE(pack) ON public.mtd_packs TO authenticated;
CREATE POLICY mtd_pack_ver ON public.mtd_packs FOR SELECT TO authenticated USING (
 public.mtd_pack_permiso('leer') AND EXISTS (SELECT 1 FROM public.boletines b WHERE b.id=mtd_packs.boletin_id)
);
CREATE POLICY mtd_pack_alta ON public.mtd_packs FOR INSERT TO authenticated WITH CHECK (
 public.mtd_pack_permiso('editar') AND EXISTS (SELECT 1 FROM public.boletines b WHERE b.id=mtd_packs.boletin_id)
);
CREATE POLICY mtd_pack_cambiar ON public.mtd_packs FOR UPDATE TO authenticated USING (
 public.mtd_pack_permiso('editar') AND EXISTS (SELECT 1 FROM public.boletines b WHERE b.id=mtd_packs.boletin_id)
) WITH CHECK (
 public.mtd_pack_permiso('editar') AND EXISTS (SELECT 1 FROM public.boletines b WHERE b.id=mtd_packs.boletin_id)
);
CREATE FUNCTION public.mtd_pack_comprobar() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE k text;
BEGIN
 IF jsonb_typeof(NEW.pack) IS DISTINCT FROM 'object' OR octet_length(NEW.pack::text)>110000 OR NEW.pack->'format' IS DISTINCT FROM '1'::jsonb THEN
  RAISE EXCEPTION 'Borrador no válido' USING ERRCODE='22023';
 END IF;
 FOR k IN SELECT jsonb_object_keys(NEW.pack) LOOP
  IF k NOT IN ('format','private','b','c','d','extras','graph','draft','dataConfirmed') THEN RAISE EXCEPTION 'Campo no permitido' USING ERRCODE='22023'; END IF;
 END LOOP;
 IF jsonb_typeof(NEW.pack->'draft') IS DISTINCT FROM 'object' OR jsonb_typeof(NEW.pack->'graph') IS DISTINCT FROM 'object' OR jsonb_typeof(NEW.pack->'private') IS DISTINCT FROM 'object' THEN
  RAISE EXCEPTION 'Estructura no válida' USING ERRCODE='22023';
 END IF;
 IF NEW.pack->'draft'->'reviewed'='true'::jsonb AND (
   NEW.pack->'graph'->'reviewed' IS DISTINCT FROM 'true'::jsonb OR NEW.pack->'dataConfirmed' IS DISTINCT FROM 'true'::jsonb OR NEW.pack->'draft'->'stale' IS DISTINCT FROM 'false'::jsonb
 ) THEN RAISE EXCEPTION 'La revisión está incompleta' USING ERRCODE='22023'; END IF;
 IF TG_OP='UPDATE' THEN NEW.revision:=OLD.revision+1; ELSE NEW.revision:=1; END IF;
 NEW.actualizado_en:=now(); NEW.actualizado_por:=auth.uid();
 RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.mtd_pack_comprobar() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER mtd_pack_comprobacion BEFORE INSERT OR UPDATE ON public.mtd_packs FOR EACH ROW EXECUTE FUNCTION public.mtd_pack_comprobar();
CREATE FUNCTION public.mtd_pack_leer(p_boletin_id text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE v_result jsonb;
BEGIN
 IF NOT public.mtd_pack_permiso('leer') OR NOT EXISTS(SELECT 1 FROM public.boletines WHERE id::text=p_boletin_id) THEN RAISE EXCEPTION 'Sin acceso' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('revision',revision,'pack',pack) INTO v_result FROM public.mtd_packs WHERE boletin_id::text=p_boletin_id;
 RETURN v_result;
END $$;
CREATE FUNCTION public.mtd_pack_guardar(p_boletin_id text,p_pack jsonb,p_expected_rev integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_id public.boletines.id%TYPE; v_revision integer;
BEGIN
 IF NOT public.mtd_pack_permiso('editar') THEN RAISE EXCEPTION 'Sin permiso de edición' USING ERRCODE='42501'; END IF;
 SELECT id INTO v_id FROM public.boletines WHERE id::text=p_boletin_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sin acceso a la ficha' USING ERRCODE='42501'; END IF;
 IF p_expected_rev IS NULL THEN
   INSERT INTO public.mtd_packs(boletin_id,pack) VALUES(v_id,p_pack) ON CONFLICT DO NOTHING RETURNING revision INTO v_revision;
 ELSE
   UPDATE public.mtd_packs SET pack=p_pack WHERE boletin_id=v_id AND revision=p_expected_rev RETURNING revision INTO v_revision;
 END IF;
 IF v_revision IS NULL THEN RAISE EXCEPTION 'Versión cambiada' USING ERRCODE='40001'; END IF;
 RETURN jsonb_build_object('revision',v_revision);
END $$;
REVOKE ALL ON FUNCTION public.mtd_pack_leer(text),public.mtd_pack_guardar(text,jsonb,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mtd_pack_leer(text),public.mtd_pack_guardar(text,jsonb,integer) TO authenticated;
COMMIT;
