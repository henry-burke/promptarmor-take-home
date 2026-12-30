-- Only the application server should access the workflow and migration tables.
DO $$
DECLARE client_role text;
BEGIN
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.users, public.submissions,
      public.submission_versions, public.comments, public.audit_logs FROM %I', client_role);
    IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON TABLE public._prisma_migrations FROM %I', client_role);
    END IF;
  END LOOP;
END $$;
