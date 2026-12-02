-- ============================================================
-- Remove 'Head of Support' from user_role_type enum
-- and delete the Head of Support user account
-- ============================================================

-- Step 1: Delete the Head of Support user from auth.users
-- (cascades to user_profiles via FK)
DO $$
DECLARE
  hos_id UUID;
BEGIN
  SELECT id INTO hos_id
  FROM auth.users
  WHERE email = 'head.support@1techlink.ng'
  LIMIT 1;

  IF hos_id IS NOT NULL THEN
    -- Nullify FK references in tickets before deleting profile
    UPDATE public.tickets SET assigned_to   = NULL WHERE assigned_to   = hos_id;
    UPDATE public.tickets SET assigned_by   = NULL WHERE assigned_by   = hos_id;
    UPDATE public.tickets SET transferred_by = NULL WHERE transferred_by = hos_id;
    UPDATE public.tickets SET created_by    = NULL WHERE created_by    = hos_id;

    -- Nullify FK references in other tables
    UPDATE public.ticket_notes       SET author_id  = NULL WHERE author_id  = hos_id;
    UPDATE public.ticket_history     SET actor_id   = NULL WHERE actor_id   = hos_id;
    UPDATE public.ticket_attachments SET uploader_id = NULL WHERE uploader_id = hos_id;
    UPDATE public.social_posts       SET created_by = NULL WHERE created_by = hos_id;
    UPDATE public.campaigns          SET created_by = NULL WHERE created_by = hos_id;
    UPDATE public.vendors            SET created_by = NULL WHERE created_by = hos_id;
    UPDATE public.surveys            SET created_by = NULL WHERE created_by = hos_id;
    UPDATE public.contacts           SET created_by = NULL WHERE created_by = hos_id;
    UPDATE public.projects           SET created_by = NULL WHERE created_by = hos_id;
    UPDATE public.chat_sessions      SET created_by = NULL WHERE created_by = hos_id;
    UPDATE public.account_activity_log SET actor_id       = NULL WHERE actor_id       = hos_id;
    UPDATE public.account_activity_log SET target_user_id = NULL WHERE target_user_id = hos_id;

    -- Delete the user_profiles row first (FK to auth.users)
    DELETE FROM public.user_profiles WHERE id = hos_id;

    -- Delete the auth user
    DELETE FROM auth.users WHERE id = hos_id;

    RAISE NOTICE 'Head of Support user deleted (id: %)', hos_id;
  ELSE
    RAISE NOTICE 'Head of Support user not found, skipping deletion.';
  END IF;
END $$;

-- Step 2: Also remove any remaining user_profiles rows with role = 'Head of Support'
-- (safety net in case the auth user was already removed but profile lingered)
DO $$
BEGIN
  DELETE FROM public.user_profiles
  WHERE role::text = 'Head of Support';
  RAISE NOTICE 'Removed any remaining Head of Support profile rows.';
END $$;

-- Step 3: Recreate user_role_type without 'Head of Support'
-- PostgreSQL does not support ALTER TYPE ... DROP VALUE, so we must:
--   a) drop the column default (it references the old type and blocks the cast)
--   b) rename the old type
--   c) create a new type with the correct values
--   d) alter the column to use the new type via USING cast
--   e) restore the column default using the new type
--   f) drop the old type

-- 3a. Drop the column default so it no longer references the old type
ALTER TABLE public.user_profiles
  ALTER COLUMN role DROP DEFAULT;

-- 3b. Rename existing type
ALTER TYPE public.user_role_type RENAME TO user_role_type_old;

-- 3c. Create new type without 'Head of Support'
CREATE TYPE public.user_role_type AS ENUM (
  'CRM Admin',
  'Customer Support',
  'BDM',
  'Marketing',
  'Digital Marketing',
  'Project Manager',
  'Management',
  'Head of Digital Marketing',
  'BDM_Support',
  'BDM_Academy',
  'BDM_Qwikkie',
  'System Admin'
);

-- 3d. Alter the column to use the new type
--     Any remaining rows with 'Head of Support' are already deleted above,
--     so the USING cast is safe.
ALTER TABLE public.user_profiles
  ALTER COLUMN role TYPE public.user_role_type
  USING role::text::public.user_role_type;

-- 3e. Restore the column default using the new type
ALTER TABLE public.user_profiles
  ALTER COLUMN role SET DEFAULT 'Customer Support'::public.user_role_type;

-- 3f. Drop the old type
DROP TYPE public.user_role_type_old;

-- Step 4: Update the table comment to remove Head of Support reference
COMMENT ON TABLE public.user_profiles IS
  'CRM user profiles. Demo accounts: admin@1techlink.ng (CRM Admin), bdm@1techlink.ng (BDM), bdm.support@1techlink.ng (BDM_Support), project.manager@1techlink.ng (Project Manager), support@1techlink.ng (Customer Support), marketing@1techlink.ng (Digital Marketing), head.marketing@1techlink.ng (Head of Digital Marketing)';
