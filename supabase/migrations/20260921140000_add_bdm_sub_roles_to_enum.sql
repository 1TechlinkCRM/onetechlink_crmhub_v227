-- Migration: Add BDM_Support, BDM_Academy, BDM_Qwikkie to user_role_type enum
-- These values were referenced in code but never added to the enum,
-- causing profile upsert failures for bdm.support@1techlink.ng and related accounts.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'user_role_type'
      AND e.enumlabel = 'BDM_Support'
  ) THEN
    ALTER TYPE public.user_role_type ADD VALUE 'BDM_Support';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'user_role_type'
      AND e.enumlabel = 'BDM_Academy'
  ) THEN
    ALTER TYPE public.user_role_type ADD VALUE 'BDM_Academy';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'user_role_type'
      AND e.enumlabel = 'BDM_Qwikkie'
  ) THEN
    ALTER TYPE public.user_role_type ADD VALUE 'BDM_Qwikkie';
  END IF;
END $$;
