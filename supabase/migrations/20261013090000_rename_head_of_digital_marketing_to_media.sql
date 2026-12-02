-- Migration: Rename 'Head of Digital Marketing' to 'Head of Digital Media' in user_role_type enum
-- Uses ALTER TYPE ... RENAME VALUE (PostgreSQL 10+) — no superuser required.

-- Step 1: Rename the enum value using the standard DDL command
ALTER TYPE public.user_role_type RENAME VALUE 'Head of Digital Marketing' TO 'Head of Digital Media';

-- Step 2: Update the table comment to reflect the rename
COMMENT ON TABLE public.user_profiles IS
'CRM user profiles. Demo accounts: admin@1techlink.ng (CRM Admin), bdm@1techlink.ng (BDM), bdm.support@1techlink.ng (BDM_Support), project.manager@1techlink.ng (Project Manager), support@1techlink.ng (Customer Support), marketing@1techlink.ng (Digital Marketing), head.marketing@1techlink.ng (Head of Digital Media)';
