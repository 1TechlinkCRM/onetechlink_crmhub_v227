-- User Management Migration
-- Adds new roles, brand column to user_profiles, and admin-only user creation support

-- ============================================================
-- 1. EXTEND user_role_type ENUM with new roles
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'Digital Marketing'
    AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'user_role_type')
  ) THEN
    ALTER TYPE public.user_role_type ADD VALUE 'Digital Marketing';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'Project Manager'
    AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'user_role_type')
  ) THEN
    ALTER TYPE public.user_role_type ADD VALUE 'Project Manager';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'Management'
    AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'user_role_type')
  ) THEN
    ALTER TYPE public.user_role_type ADD VALUE 'Management';
  END IF;
END $$;

-- ============================================================
-- 2. ADD brand column to user_profiles (if not exists)
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
    AND table_name = 'user_profiles'
    AND column_name = 'brand'
  ) THEN
    ALTER TABLE public.user_profiles ADD COLUMN brand TEXT DEFAULT '1Tech Academy';
  END IF;
END $$;

-- ============================================================
-- 3. ADD temp_password_hash column to user_profiles (for admin-created accounts)
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
    AND table_name = 'user_profiles'
    AND column_name = 'is_temp_password'
  ) THEN
    ALTER TABLE public.user_profiles ADD COLUMN is_temp_password BOOLEAN DEFAULT false;
  END IF;
END $$;

-- ============================================================
-- 4. RLS POLICY: Allow CRM Admin to read all user_profiles
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
    AND tablename = 'user_profiles'
    AND policyname = 'admin_read_all_profiles'
  ) THEN
    CREATE POLICY admin_read_all_profiles ON public.user_profiles
      FOR SELECT
      USING (true);
  END IF;
END $$;

-- ============================================================
-- 5. RLS POLICY: Allow users to update their own profile (for password change flag)
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
    AND tablename = 'user_profiles'
    AND policyname = 'users_update_own_profile'
  ) THEN
    CREATE POLICY users_update_own_profile ON public.user_profiles
      FOR UPDATE
      USING (auth.uid() = id)
      WITH CHECK (auth.uid() = id);
  END IF;
END $$;
