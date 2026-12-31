CREATE TABLE organizations (id uuid PRIMARY KEY, name text NOT NULL);
INSERT INTO organizations VALUES ('00000000-0000-4000-8000-000000000000','ClearPath Financial');
ALTER TABLE users
  ADD COLUMN "organizationId" uuid NOT NULL DEFAULT '00000000-0000-4000-8000-000000000000' REFERENCES organizations(id),
  ADD COLUMN active boolean NOT NULL DEFAULT true;
-- Historical campaigns follow their original owner. Never move an identity between workspaces.
CREATE FUNCTION prevent_workspace_move() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW."organizationId" <> OLD."organizationId" THEN
    RAISE EXCEPTION 'Provision a separate workspace identity';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fixed_workspace BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION prevent_workspace_move();
ALTER TABLE submission_versions ADD COLUMN "sourceUrl" text, ADD COLUMN "assetDigest" text,
  ADD COLUMN "scanStatus" text,
  ADD CHECK ("sourceUrl" IS NULL OR "assetKey" IS NOT NULL);
CREATE INDEX users_workspace_role ON users ("organizationId",role);
CREATE INDEX active_queue ON submissions ("launchDate",id) WHERE "archivedAt" IS NULL;
CREATE INDEX active_owner ON submissions ("submitterId","launchDate",id) WHERE "archivedAt" IS NULL;
CREATE INDEX decision_history ON audit_logs ("versionId","createdAt") WHERE action='STATUS_CHANGED';
CREATE INDEX activity_feed ON audit_logs ("createdAt" DESC,id DESC);
CREATE INDEX comment_order ON comments ("versionId","createdAt",id);
CREATE INDEX asset_reference ON submission_versions ("assetKey") WHERE "assetKey" IS NOT NULL;

CREATE TABLE rate_windows (key text PRIMARY KEY, started timestamptz NOT NULL, hits integer NOT NULL);
CREATE TABLE drafts (owner uuid REFERENCES users(id), scope text, body jsonb NOT NULL,
  updated timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner,scope));
CREATE INDEX draft_expiry ON drafts(updated);
CREATE TABLE inbox_reads (owner uuid PRIMARY KEY REFERENCES users(id), seen timestamptz NOT NULL);
GRANT SELECT ON organizations TO clearpath_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON rate_windows,drafts TO clearpath_app;
GRANT SELECT, INSERT, UPDATE ON inbox_reads TO clearpath_app;
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE inbox_reads ENABLE ROW LEVEL SECURITY;
CREATE POLICY app ON organizations FOR SELECT TO clearpath_app USING (true);
CREATE POLICY app ON drafts TO clearpath_app USING (true);
CREATE POLICY app ON rate_windows TO clearpath_app USING (true);
CREATE POLICY app ON inbox_reads TO clearpath_app USING (true);

DO $migration$
BEGIN
  IF to_regclass('storage.objects') IS NULL THEN RETURN; END IF;
  DROP POLICY campaign_read ON storage.objects;
  DROP POLICY campaign_upload ON storage.objects;
  CREATE FUNCTION clearpath_private.can_access_asset(path text, writing boolean)
    RETURNS boolean LANGUAGE SQL STABLE SECURITY DEFINER SET search_path='' AS $$
    SELECT EXISTS (
      SELECT 1 FROM public.users u WHERE u.id=auth.uid() AND u.active AND
      (u."organizationId"='00000000-0000-4000-8000-000000000000' OR auth.jwt()->>'aal'='aal2')
      AND ((u.role='SUBMITTER' AND split_part(path,'/',1)=u.id::text
          AND (NOT writing OR (SELECT count(*) FROM storage.objects o
            WHERE o.bucket_id='campaign-assets' AND o.name LIKE u.id::text || '/%'
            AND o.created_at > now()-interval '1 day') < 100))
        OR (NOT writing AND u.role IN ('ADMIN','REVIEWER') AND EXISTS (
          SELECT 1 FROM public.submission_versions v
          JOIN public.submissions s ON s.id=v."submissionId"
          JOIN public.users owner ON owner.id=s."submitterId"
          WHERE v."assetKey"=path AND s."archivedAt" IS NULL
          AND owner."organizationId"=u."organizationId"
          AND (v."scanStatus"='clean' OR u."organizationId"='00000000-0000-4000-8000-000000000000')
        )))
    ) $$;
  REVOKE ALL ON FUNCTION clearpath_private.can_access_asset(text,boolean) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION clearpath_private.can_access_asset(text,boolean) TO authenticated;
  CREATE POLICY campaign_upload ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id='campaign-assets' AND clearpath_private.can_access_asset(name,true));
  CREATE POLICY campaign_read ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id='campaign-assets' AND clearpath_private.can_access_asset(name,false));
END $migration$;
