/*
# BDM Role Restructure — Step 2: Migrate Users, Remove BDM_Support, Lock Brand Rules

1. Purpose
- Move every existing generic-BDM user to the correct brand-specific role (their brand
  column is the reliable record, confirmed against the backup taken in step 1).
- Completely remove the BDM_Support role: both BDM_Support accounts had zero linked
  business records (verified: 0 contacts, tickets, ticket notes, vendors, activity-log
  entries created), so their removal orphans nothing. Their profiles, auth accounts and
  sessions are removed; audit history (this activity log + backups) is preserved.
- Update the row-level-security brand helper so the new roles are brand-locked at the
  database level, and retire the old BDM values from the security mapping.

2. Modified Tables
- `user_profiles`:
  - Role changes (brand column unchanged, preserving the source of truth):
    - bdm@1techlink.ng (Rotimi Adeyemi, brand '1Tech Academy') → 'BDM 1Tech Academy'
    - salamibusayo@gmail.com (Salami Busayo, brand '1Tech Academy') → 'BDM 1Tech Academy'
    - bamoral@gmail.com (Bamoral, brand 'Qwikkie') → 'BDM Qwikkie'
  - Removed accounts (BDM_Support, no linked records):
    - bdm.support@1techlink.ng (BDM Support)
    - adegboyega@gmail.com (Adegboyega Nusirat)
- `auth.users`: the two BDM_Support auth records are deleted (revokes login, sessions
  and credentials). All other auth accounts untouched.

3. Security Changes
- `user_allowed_brands()` (SECURITY DEFINER, used by all brand RLS policies):
  - 'BDM 1Tech Academy' and 'Customer Support 1Tech Academy' → ['1Tech Academy'] only.
  - 'BDM Qwikkie' and 'Customer Support Qwikkie' → ['Qwikkie'] only.
  - Everyone else keeps the previous behaviour (privileged roles see both brands).
  - EXECUTE re-granted to `authenticated` only; revoked from PUBLIC/anon.
- New records written by brand-locked roles automatically satisfy the RLS brand checks,
  enforcing brand data protection at the database level.

4. Audit Trail
- One `account_activity_log` entry per changed/removed account records the previous
  role, the new role (or removal) and the reason. Existing logs untouched.

5. Important Notes
- No contacts, tickets, vendors or activity logs are deleted.
- Old enum values stay in the type (read-only legacy) but no user carries them and the
  application no longer offers them.
*/

-- ── Migrate generic BDM users to brand-specific roles ──
UPDATE public.user_profiles
SET role = 'BDM 1Tech Academy'
WHERE email IN ('bdm@1techlink.ng', 'salamibusayo@gmail.com') AND role = 'BDM';

UPDATE public.user_profiles
SET role = 'BDM Qwikkie'
WHERE email = 'bamoral@gmail.com' AND role = 'BDM';

-- ── Audit: role migrations ──
INSERT INTO public.account_activity_log
  (actor_id, actor_name, actor_role, performed_by_name, performed_by_email, action_type, target_user_id, target_user_name, target_user_email, details)
SELECT
  up.id, COALESCE(up.full_name, 'System'), 'System Admin', 'System Migration', 'system@1techlink.ng',
  'role_migrated', up.id, COALESCE(up.full_name, ''), up.email,
  jsonb_build_object(
    'message', 'Role migrated during BDM restructure: BDM → BDM 1Tech Academy',
    'previous_role', 'BDM', 'new_role', 'BDM 1Tech Academy', 'brand', up.brand)
FROM public.user_profiles up
WHERE up.role = 'BDM 1Tech Academy' AND up.email IN ('bdm@1techlink.ng', 'salamibusayo@gmail.com');

INSERT INTO public.account_activity_log
  (actor_id, actor_name, actor_role, performed_by_name, performed_by_email, action_type, target_user_id, target_user_name, target_user_email, details)
SELECT
  up.id, COALESCE(up.full_name, 'System'), 'System Admin', 'System Migration', 'system@1techlink.ng',
  'role_migrated', up.id, COALESCE(up.full_name, ''), up.email,
  jsonb_build_object(
    'message', 'Role migrated during BDM restructure: BDM → BDM Qwikkie',
    'previous_role', 'BDM', 'new_role', 'BDM Qwikkie', 'brand', up.brand)
FROM public.user_profiles up
WHERE up.role = 'BDM Qwikkie' AND up.email = 'bamoral@gmail.com';

-- ── Audit: BDM_Support removals (before deleting profiles) ──
INSERT INTO public.account_activity_log
  (actor_id, actor_name, actor_role, performed_by_name, performed_by_email, action_type, target_user_id, target_user_name, target_user_email, details)
SELECT
  NULL, 'System Migration', 'System Admin', 'System Migration', 'system@1techlink.ng',
  'account_removed_obsolete_role', up.id, COALESCE(up.full_name, ''), up.email,
  jsonb_build_object(
    'message', 'BDM_Support account removed during role restructure (no linked business records; backup table _backup_user_profiles_bdm_20261209)',
    'previous_role', 'BDM_Support', 'brand', up.brand, 'removed_at', now())
FROM public.user_profiles up
WHERE up.role = 'BDM_Support';

-- ── Remove BDM_Support profiles, then their auth accounts (revokes login/sessions) ──
DELETE FROM public.user_profiles WHERE role = 'BDM_Support';

DO $$
DECLARE
  removed uuid;
BEGIN
  FOREACH removed IN ARRAY ARRAY(
    SELECT bu.id FROM public._backup_user_profiles_bdm_20261209 bu WHERE bu.role = 'BDM_Support'
  )
  LOOP
    DELETE FROM auth.users WHERE id = removed;
  END LOOP;
END $$;

-- ── Brand-locked security helper: new BDM roles scoped to one brand ──
CREATE OR REPLACE FUNCTION public.user_allowed_brands() RETURNS TABLE (brand text)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN up.role IN ('Customer Support 1Tech Academy', 'BDM 1Tech Academy') THEN ARRAY['1Tech Academy'::text]
    WHEN up.role IN ('Customer Support Qwikkie', 'BDM Qwikkie')              THEN ARRAY['Qwikkie'::text]
    ELSE ARRAY['1Tech Academy'::text, 'Qwikkie'::text]
  END
  FROM public.user_profiles up
  WHERE up.id = auth.uid();
$$;

REVOKE EXECUTE ON FUNCTION public.user_allowed_brands() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_allowed_brands() TO authenticated;
