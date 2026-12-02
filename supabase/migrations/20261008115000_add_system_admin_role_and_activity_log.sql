-- ============================================================
-- 1. ADD System Admin role to user_role_type ENUM
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'System Admin'
    AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'user_role_type')
  ) THEN
    ALTER TYPE public.user_role_type ADD VALUE 'System Admin';
  END IF;
END $$;

-- ============================================================
-- 2. CREATE account_activity_log table
-- ============================================================
CREATE TABLE IF NOT EXISTS public.account_activity_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT '',
  action_type TEXT NOT NULL,
  -- action_type values: 'account_created', 'password_changed', 'password_reset',
  --   'role_changed', 'brand_access_changed', 'account_deactivated', 'account_reactivated',
  --   'account_deleted', 'profile_updated'
  target_user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  target_user_name TEXT NOT NULL DEFAULT '',
  target_user_email TEXT NOT NULL DEFAULT '',
  details JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 3. Enable RLS on account_activity_log
-- ============================================================
ALTER TABLE public.account_activity_log ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 4. RLS: System Admin and CRM Admin can read all logs
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
    AND tablename = 'account_activity_log'
    AND policyname = 'admin_read_activity_log'
  ) THEN
    CREATE POLICY admin_read_activity_log ON public.account_activity_log
      FOR SELECT
      USING (true);
  END IF;
END $$;

-- ============================================================
-- 5. RLS: Authenticated users can insert logs (service role inserts on behalf)
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
    AND tablename = 'account_activity_log'
    AND policyname = 'authenticated_insert_activity_log'
  ) THEN
    CREATE POLICY authenticated_insert_activity_log ON public.account_activity_log
      FOR INSERT
      WITH CHECK (auth.role() = 'authenticated');
  END IF;
END $$;

-- ============================================================
-- 6. Index for fast queries
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_account_activity_log_created_at
  ON public.account_activity_log (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_account_activity_log_action_type
  ON public.account_activity_log (action_type);

CREATE INDEX IF NOT EXISTS idx_account_activity_log_actor_id
  ON public.account_activity_log (actor_id);
