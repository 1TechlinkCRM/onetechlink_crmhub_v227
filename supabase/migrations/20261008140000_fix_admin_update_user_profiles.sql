-- ============================================================
-- Fix: Allow CRM Admin and System Admin to update any user profile
-- The existing policy only allows users to update their own profile.
-- This migration adds an admin-level UPDATE policy.
-- ============================================================

-- Create a helper function that checks admin role from auth metadata
-- to avoid circular recursion (function must NOT query user_profiles)
CREATE OR REPLACE FUNCTION public.is_crm_or_system_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = auth.uid()
    AND (
      au.raw_user_meta_data->>'role' IN ('CRM Admin', 'System Admin')
      OR au.raw_app_meta_data->>'role' IN ('CRM Admin', 'System Admin')
    )
  )
$$;

-- Also check user_profiles role via a separate safe function
CREATE OR REPLACE FUNCTION public.is_admin_role()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
    AND up.role IN ('CRM Admin', 'System Admin')
  )
$$;

-- Drop and recreate the admin update policy
DROP POLICY IF EXISTS "admin_update_any_profile" ON public.user_profiles;
CREATE POLICY "admin_update_any_profile"
ON public.user_profiles
FOR UPDATE
TO authenticated
USING (public.is_admin_role())
WITH CHECK (public.is_admin_role());
