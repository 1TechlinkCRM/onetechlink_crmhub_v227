/*
# BDM Role Restructure — Step 1: Backups and New Role Values

1. Purpose
- Restructure the Business Development Manager roles into two brand-specific roles:
  "BDM 1Tech Academy" and "BDM Qwikkie".
- This first migration ONLY (a) creates backup copies of the affected accounts and
  (b) adds the two new role values to the `user_role_type` role list.
- Nothing is deleted and no rows are changed yet.

2. New Tables (backups, intentionally kept for audit/history)
- `_backup_user_profiles_bdm_20261209`: full copies of every user profile row whose
  role is 'BDM', 'BDM_Support', 'BDM_Academy' or 'BDM_Qwikkie' (including their
  brand, department and password-status fields) taken before any change.
- `_backup_auth_users_bdm_20261209`: the matching authentication records (id, email,
  display metadata, timestamps) for the same accounts.
- These tables have no grants: only service/admin tooling can read them. They are
  NOT exposed through the Data API.

3. Modified Types
- `user_role_type` (Postgres enum used by `user_profiles.role`):
  - Adds value 'BDM 1Tech Academy' (brand-locked Business Development Manager for 1Tech Academy).
  - Adds value 'BDM Qwikkie' (brand-locked Business Development Manager for Qwikkie).
- The old values ('BDM', 'BDM_Support', 'BDM_Academy', 'BDM_Qwikkie') remain in the
  enum for now so historical rows stay readable; they are retired from assignment in
  the application layer and the follow-up migration.

4. Security
- No RLS or policy changes in this step. New enum values do not change access.
- Helper functions `user_allowed_brands()` / `is_brand_privileged()` are updated in
  the follow-up migration to grant the new roles their single-brand scope.

5. Important Notes
- Enum values cannot be used in the same transaction that adds them, so the data
  migration (moving users to the new roles, removing BDM_Support accounts) runs as
  the follow-up migration `20261209120001_bdm_role_restructure_migrate.sql`.
- Data preservation: backups are created before any account change.
*/

-- ── Backups (data preservation before any modification) ──
CREATE TABLE IF NOT EXISTS public._backup_user_profiles_bdm_20261209 AS
SELECT * FROM public.user_profiles
WHERE role IN ('BDM', 'BDM_Support', 'BDM_Academy', 'BDM_Qwikkie');

CREATE TABLE IF NOT EXISTS public._backup_auth_users_bdm_20261209 AS
SELECT id, email, raw_user_meta_data, created_at, last_sign_in_at
FROM auth.users
WHERE id IN (SELECT id FROM public._backup_user_profiles_bdm_20261209);

-- ── New role values ──
ALTER TYPE user_role_type ADD VALUE IF NOT EXISTS 'BDM 1Tech Academy';
ALTER TYPE user_role_type ADD VALUE IF NOT EXISTS 'BDM Qwikkie';
