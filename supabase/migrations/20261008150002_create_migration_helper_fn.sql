-- Migration: Add Head of Support enum value directly
-- This migration adds the 'Head of Support' value to user_role_type enum
-- It is idempotent - safe to run multiple times

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'Head of Support'
    AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'user_role_type')
  ) THEN
    ALTER TYPE public.user_role_type ADD VALUE 'Head of Support';
  END IF;
END $$;

-- Update the table comment to document the new role
COMMENT ON TABLE public.user_profiles IS
  'CRM user profiles. Demo accounts: admin@1techlink.ng (CRM Admin), bdm@1techlink.ng (BDM), bdm.support@1techlink.ng (BDM_Support), project.manager@1techlink.ng (Project Manager), support@1techlink.ng (Customer Support), marketing@1techlink.ng (Digital Marketing), head.marketing@1techlink.ng (Head of Digital Marketing), head.support@1techlink.ng (Head of Support)';

-- Create a simple marker function so the app can verify this migration ran
CREATE OR REPLACE FUNCTION public.head_of_support_migration_applied()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'Head of Support'
    AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'user_role_type')
  );
$$;

GRANT EXECUTE ON FUNCTION public.head_of_support_migration_applied() TO service_role, authenticated, anon;
