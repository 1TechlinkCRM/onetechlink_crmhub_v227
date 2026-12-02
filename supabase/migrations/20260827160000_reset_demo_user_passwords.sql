-- Fix: Reset passwords and ensure auth state is correct for all 5 demo users
-- Root cause: encrypted_password may be stale/invalid from initial seeding.
-- This migration force-updates the password hash and ensures email_confirmed_at is set.

DO $$
BEGIN
  -- Reset password for admin@1techlink.ng
  UPDATE auth.users
  SET
    encrypted_password = crypt('Admin@1234', gen_salt('bf', 10)),
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
  WHERE email = 'admin@1techlink.ng';

  -- Reset password for marketing@1techlink.ng
  UPDATE auth.users
  SET
    encrypted_password = crypt('Marketing@1234', gen_salt('bf', 10)),
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
  WHERE email = 'marketing@1techlink.ng';

  -- Reset password for support@1techlink.ng
  UPDATE auth.users
  SET
    encrypted_password = crypt('Support@1234', gen_salt('bf', 10)),
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
  WHERE email = 'support@1techlink.ng';

  -- Reset password for bdm@1techlink.ng
  UPDATE auth.users
  SET
    encrypted_password = crypt('BDM@1234', gen_salt('bf', 10)),
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
  WHERE email = 'bdm@1techlink.ng';

  -- Reset password for support2@1techlink.ng
  UPDATE auth.users
  SET
    encrypted_password = crypt('Support@1234', gen_salt('bf', 10)),
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
  WHERE email = 'support2@1techlink.ng';

  -- Ensure auth.identities exist and are up to date for all demo users
  INSERT INTO auth.identities (
    id, user_id, provider_id, provider, identity_data,
    last_sign_in_at, created_at, updated_at
  )
  SELECT
    gen_random_uuid(),
    u.id,
    u.id::TEXT,
    'email',
    jsonb_build_object('sub', u.id::TEXT, 'email', u.email, 'email_verified', true),
    now(), now(), now()
  FROM auth.users u
  WHERE u.email IN (
    'admin@1techlink.ng',
    'marketing@1techlink.ng',
    'support@1techlink.ng',
    'bdm@1techlink.ng',
    'support2@1techlink.ng'
  )
  ON CONFLICT (provider, provider_id) DO UPDATE
    SET
      identity_data = EXCLUDED.identity_data,
      updated_at = now();

  RAISE NOTICE 'Demo user passwords reset and identities refreshed successfully.';

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Error resetting demo user passwords: %', SQLERRM;
END $$;
