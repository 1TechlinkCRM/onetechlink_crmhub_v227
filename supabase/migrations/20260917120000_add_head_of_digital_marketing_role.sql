-- Migration: Add 'Head of Digital Marketing' to user_role_type enum
-- This fixes the HDM demo account sign-in failure caused by the missing enum value.

DO $$
BEGIN
  -- Only add the value if it doesn't already exist in the enum
  IF NOT EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'user_role_type'
      AND e.enumlabel = 'Head of Digital Marketing'
  ) THEN
    ALTER TYPE public.user_role_type ADD VALUE 'Head of Digital Marketing';
  END IF;
END $$;
