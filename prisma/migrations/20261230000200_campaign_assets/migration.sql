-- Local Postgres does not have Supabase Storage or Auth.
DO $migration$
BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN RETURN; END IF;

  INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
  VALUES ('campaign-assets','campaign-assets',false,5242880,ARRAY['image/png','image/jpeg','application/pdf']);

  CREATE SCHEMA IF NOT EXISTS clearpath_private;
  GRANT USAGE ON SCHEMA clearpath_private TO authenticated;
  CREATE FUNCTION clearpath_private.asset_role() RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
    AS 'SELECT role::text FROM public.users WHERE id = auth.uid()';
  REVOKE ALL ON FUNCTION clearpath_private.asset_role() FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION clearpath_private.asset_role() TO authenticated;

  CREATE POLICY campaign_upload ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id='campaign-assets' AND (storage.foldername(name))[1]=auth.uid()::text
      AND clearpath_private.asset_role()='SUBMITTER');
  CREATE POLICY campaign_read ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id='campaign-assets' AND (clearpath_private.asset_role()='REVIEWER'
      OR ((storage.foldername(name))[1]=auth.uid()::text AND clearpath_private.asset_role()='SUBMITTER')));
END $migration$;
