-- Fix: Add missing auth.identities records for demo users
-- Root cause: auth.users rows exist but auth.identities rows are missing,
-- which prevents Supabase from authenticating users via email/password.

DO $$
DECLARE
  admin_id UUID;
  marketing_id UUID;
  support_id UUID;
  bdm_id UUID;
  support2_id UUID;
BEGIN
  -- Fetch existing user IDs from auth.users
  SELECT id INTO admin_id FROM auth.users WHERE email = 'admin@1techlink.ng' LIMIT 1;
  SELECT id INTO marketing_id FROM auth.users WHERE email = 'marketing@1techlink.ng' LIMIT 1;
  SELECT id INTO support_id FROM auth.users WHERE email = 'support@1techlink.ng' LIMIT 1;
  SELECT id INTO bdm_id FROM auth.users WHERE email = 'bdm@1techlink.ng' LIMIT 1;
  SELECT id INTO support2_id FROM auth.users WHERE email = 'support2@1techlink.ng' LIMIT 1;

  -- Insert auth.identities for each user (required for email/password login)
  -- identity_data must include email and sub (= user id) fields
  IF admin_id IS NOT NULL THEN
    INSERT INTO auth.identities (
      id, user_id, provider_id, provider, identity_data,
      last_sign_in_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(),
      admin_id,
      admin_id::TEXT,
      'email',
      jsonb_build_object('sub', admin_id::TEXT, 'email', 'admin@1techlink.ng', 'email_verified', true),
      now(), now(), now()
    ) ON CONFLICT (provider, provider_id) DO NOTHING;
  END IF;

  IF marketing_id IS NOT NULL THEN
    INSERT INTO auth.identities (
      id, user_id, provider_id, provider, identity_data,
      last_sign_in_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(),
      marketing_id,
      marketing_id::TEXT,
      'email',
      jsonb_build_object('sub', marketing_id::TEXT, 'email', 'marketing@1techlink.ng', 'email_verified', true),
      now(), now(), now()
    ) ON CONFLICT (provider, provider_id) DO NOTHING;
  END IF;

  IF support_id IS NOT NULL THEN
    INSERT INTO auth.identities (
      id, user_id, provider_id, provider, identity_data,
      last_sign_in_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(),
      support_id,
      support_id::TEXT,
      'email',
      jsonb_build_object('sub', support_id::TEXT, 'email', 'support@1techlink.ng', 'email_verified', true),
      now(), now(), now()
    ) ON CONFLICT (provider, provider_id) DO NOTHING;
  END IF;

  IF bdm_id IS NOT NULL THEN
    INSERT INTO auth.identities (
      id, user_id, provider_id, provider, identity_data,
      last_sign_in_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(),
      bdm_id,
      bdm_id::TEXT,
      'email',
      jsonb_build_object('sub', bdm_id::TEXT, 'email', 'bdm@1techlink.ng', 'email_verified', true),
      now(), now(), now()
    ) ON CONFLICT (provider, provider_id) DO NOTHING;
  END IF;

  IF support2_id IS NOT NULL THEN
    INSERT INTO auth.identities (
      id, user_id, provider_id, provider, identity_data,
      last_sign_in_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(),
      support2_id,
      support2_id::TEXT,
      'email',
      jsonb_build_object('sub', support2_id::TEXT, 'email', 'support2@1techlink.ng', 'email_verified', true),
      now(), now(), now()
    ) ON CONFLICT (provider, provider_id) DO NOTHING;
  END IF;

  RAISE NOTICE 'auth.identities records created for all demo users.';

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Failed to insert auth.identities: %', SQLERRM;
END $$;
