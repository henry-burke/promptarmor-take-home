BEGIN;
CREATE TABLE public.scanner_endpoint (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  ip text NOT NULL,
  certificate text NOT NULL,
  signature text NOT NULL
);
ALTER TABLE public.scanner_endpoint ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.scanner_endpoint FROM PUBLIC, clearpath_app;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON public.scanner_endpoint FROM anon, authenticated;
  END IF;
END $$;
GRANT SELECT, INSERT ON public.scanner_endpoint TO clearpath_app;
CREATE POLICY scanner_read ON public.scanner_endpoint FOR SELECT TO clearpath_app USING (true);
CREATE POLICY scanner_register ON public.scanner_endpoint FOR INSERT TO clearpath_app WITH CHECK (singleton);
COMMIT;
