-- Migration: Add Head of Customer Support and Social Media Manager roles
-- Timestamp: 20261009120000

DO $$
BEGIN
  -- Add 'Head of Customer Support' to user_role_type enum if not already present
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'Head of Customer Support'
      AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'user_role_type')
  ) THEN
    ALTER TYPE user_role_type ADD VALUE 'Head of Customer Support';
  END IF;
END;
$$;

DO $$
BEGIN
  -- Add 'Social Media Manager' to user_role_type enum if not already present
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'Social Media Manager'
      AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'user_role_type')
  ) THEN
    ALTER TYPE user_role_type ADD VALUE 'Social Media Manager';
  END IF;
END;
$$;

-- Ensure account_activity_log table exists with all required columns
CREATE TABLE IF NOT EXISTS public.account_activity_log (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  action_type text NOT NULL,
  target_user_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  target_user_email text NOT NULL,
  target_user_name text,
  performed_by_email text NOT NULL,
  performed_by_name text,
  details text,
  metadata jsonb,
  created_at timestamptz DEFAULT now() NOT NULL
);

-- Enable RLS
ALTER TABLE public.account_activity_log ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any to avoid conflicts
DROP POLICY IF EXISTS "System admins can read account_activity_log" ON public.account_activity_log;
DROP POLICY IF EXISTS "Authenticated users can insert account_activity_log" ON public.account_activity_log;

-- System admins can read all log entries
CREATE POLICY "System admins can read account_activity_log"
  ON public.account_activity_log
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND role::text = 'System Admin'
    )
  );

-- Any authenticated user can insert log entries (actions are performed by authenticated users)
CREATE POLICY "Authenticated users can insert account_activity_log"
  ON public.account_activity_log
  FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);
