-- Run in psql as the provisioning owner after creating a confirmed Auth user.
-- Example variables are documented in docs/operations.md.
\set ON_ERROR_STOP on
BEGIN;
INSERT INTO organizations(id,name) VALUES (:'org_id',:'org_name') ON CONFLICT(id) DO NOTHING;
INSERT INTO users (id,email,name,role,"organizationId")
SELECT id,email,:'display_name',:'role'::"Role",:'org_id'::uuid
FROM auth.users WHERE id=:'auth_id'::uuid AND email_confirmed_at IS NOT NULL
 AND :'org_id'::uuid <> '00000000-0000-4000-8000-000000000000';
\if :ROW_COUNT
 COMMIT;
\else
 ROLLBACK;
 \echo 'No confirmed identity or invalid workspace'
 \quit 1
\endif
