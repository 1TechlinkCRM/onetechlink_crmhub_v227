-- ============================================================
-- Set department for Head of Support users
-- Compares role as text to avoid enum cast errors at runtime.
-- ============================================================
UPDATE public.user_profiles
  SET department = 'Support'
  WHERE role::text = 'Head of Support';
