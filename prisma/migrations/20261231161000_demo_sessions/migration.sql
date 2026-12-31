BEGIN;
CREATE TABLE public.demo_sessions (
  digest text PRIMARY KEY CHECK (length(digest)=64),
  profile uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  draft uuid NOT NULL DEFAULT gen_random_uuid(),
  expires timestamptz NOT NULL DEFAULT (now() + interval '2 hours')
);
CREATE INDEX demo_sessions_expiry ON public.demo_sessions(expires);
ALTER TABLE public.demo_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.demo_sessions FROM PUBLIC, clearpath_app;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON public.demo_sessions FROM anon, authenticated;
  END IF;
END $$;
GRANT SELECT, DELETE ON public.demo_sessions TO clearpath_app;
GRANT INSERT (digest,profile) ON public.demo_sessions TO clearpath_app;
CREATE POLICY demo_sessions_runtime ON public.demo_sessions FOR ALL TO clearpath_app
  USING (true) WITH CHECK (EXISTS (
    SELECT 1 FROM public.users u WHERE u.id=profile AND u.active
    AND u."organizationId"='00000000-0000-4000-8000-000000000000'
    AND u.role IN ('REVIEWER','SUBMITTER')
  ));

-- Only return eligibility for an existing demo profile. Never expose auth rows.
-- Standalone development databases have no Supabase Auth schema.
CREATE FUNCTION public.demo_eligible(profile_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id=profile_id AND u.active
    AND u."organizationId"='00000000-0000-4000-8000-000000000000'
    AND u.role IN ('REVIEWER','SUBMITTER')) THEN RETURN false; END IF;
  IF to_regclass('auth.users') IS NULL THEN RETURN true; END IF;
  RETURN EXISTS (SELECT 1 FROM auth.users a JOIN public.users u ON u.id=a.id
    WHERE a.id=profile_id AND lower(a.email)=lower(u.email)
    AND a.email_confirmed_at IS NOT NULL AND a.deleted_at IS NULL
    AND (a.banned_until IS NULL OR a.banned_until <= now()));
END $$;
REVOKE ALL ON FUNCTION public.demo_eligible(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.demo_eligible(uuid) TO clearpath_app;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE EXECUTE ON FUNCTION public.demo_eligible(uuid) FROM anon, authenticated;
  END IF;
END $$;
COMMIT;
