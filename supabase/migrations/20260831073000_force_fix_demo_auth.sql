-- Force-fix demo user authentication
-- Previous migrations used ON CONFLICT DO NOTHING for identities, leaving stale records.
-- This migration force-updates passwords AND identities using DO UPDATE to guarantee fresh state.

DO $$
DECLARE
  admin_id UUID;
  marketing_id UUID;
  support_id UUID;
  bdm_id UUID;
  support2_id UUID;
BEGIN
  -- Fetch existing user IDs
  SELECT id INTO admin_id FROM auth.users WHERE email = 'admin@1techlink.ng' LIMIT 1;
  SELECT id INTO marketing_id FROM auth.users WHERE email = 'marketing@1techlink.ng' LIMIT 1;
  SELECT id INTO support_id FROM auth.users WHERE email = 'support@1techlink.ng' LIMIT 1;
  SELECT id INTO bdm_id FROM auth.users WHERE email = 'bdm@1techlink.ng' LIMIT 1;
  SELECT id INTO support2_id FROM auth.users WHERE email = 'support2@1techlink.ng' LIMIT 1;

  -- Force-update all auth.users fields that affect login
  UPDATE auth.users SET
    encrypted_password        = crypt('Admin@1234', gen_salt('bf', 10)),
    email_confirmed_at        = COALESCE(email_confirmed_at, now()),
    confirmation_token        = '',
    recovery_token            = '',
    email_change_token_new    = '',
    email_change              = '',
    email_change_token_current = '',
    email_change_confirm_status = 0,
    reauthentication_token    = '',
    banned_until              = NULL,
    deleted_at                = NULL,
    is_sso_user               = false,
    is_anonymous              = false,
    updated_at                = now()
  WHERE email = 'admin@1techlink.ng';

  UPDATE auth.users SET
    encrypted_password        = crypt('Marketing@1234', gen_salt('bf', 10)),
    email_confirmed_at        = COALESCE(email_confirmed_at, now()),
    confirmation_token        = '',
    recovery_token            = '',
    email_change_token_new    = '',
    email_change              = '',
    email_change_token_current = '',
    email_change_confirm_status = 0,
    reauthentication_token    = '',
    banned_until              = NULL,
    deleted_at                = NULL,
    is_sso_user               = false,
    is_anonymous              = false,
    updated_at                = now()
  WHERE email = 'marketing@1techlink.ng';

  UPDATE auth.users SET
    encrypted_password        = crypt('Support@1234', gen_salt('bf', 10)),
    email_confirmed_at        = COALESCE(email_confirmed_at, now()),
    confirmation_token        = '',
    recovery_token            = '',
    email_change_token_new    = '',
    email_change              = '',
    email_change_token_current = '',
    email_change_confirm_status = 0,
    reauthentication_token    = '',
    banned_until              = NULL,
    deleted_at                = NULL,
    is_sso_user               = false,
    is_anonymous              = false,
    updated_at                = now()
  WHERE email = 'support@1techlink.ng';

  UPDATE auth.users SET
    encrypted_password        = crypt('BDM@1234', gen_salt('bf', 10)),
    email_confirmed_at        = COALESCE(email_confirmed_at, now()),
    confirmation_token        = '',
    recovery_token            = '',
    email_change_token_new    = '',
    email_change              = '',
    email_change_token_current = '',
    email_change_confirm_status = 0,
    reauthentication_token    = '',
    banned_until              = NULL,
    deleted_at                = NULL,
    is_sso_user               = false,
    is_anonymous              = false,
    updated_at                = now()
  WHERE email = 'bdm@1techlink.ng';

  UPDATE auth.users SET
    encrypted_password        = crypt('Support@1234', gen_salt('bf', 10)),
    email_confirmed_at        = COALESCE(email_confirmed_at, now()),
    confirmation_token        = '',
    recovery_token            = '',
    email_change_token_new    = '',
    email_change              = '',
    email_change_token_current = '',
    email_change_confirm_status = 0,
    reauthentication_token    = '',
    banned_until              = NULL,
    deleted_at                = NULL,
    is_sso_user               = false,
    is_anonymous              = false,
    updated_at                = now()
  WHERE email = 'support2@1techlink.ng';

  -- Force-update auth.identities using DO UPDATE (not DO NOTHING)
  -- This ensures stale identity_data from previous migrations is refreshed.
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
    )
    ON CONFLICT (provider, provider_id) DO UPDATE SET
      identity_data    = jsonb_build_object('sub', admin_id::TEXT, 'email', 'admin@1techlink.ng', 'email_verified', true),
      user_id          = admin_id,
      last_sign_in_at  = now(),
      updated_at       = now();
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
    )
    ON CONFLICT (provider, provider_id) DO UPDATE SET
      identity_data    = jsonb_build_object('sub', marketing_id::TEXT, 'email', 'marketing@1techlink.ng', 'email_verified', true),
      user_id          = marketing_id,
      last_sign_in_at  = now(),
      updated_at       = now();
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
    )
    ON CONFLICT (provider, provider_id) DO UPDATE SET
      identity_data    = jsonb_build_object('sub', support_id::TEXT, 'email', 'support@1techlink.ng', 'email_verified', true),
      user_id          = support_id,
      last_sign_in_at  = now(),
      updated_at       = now();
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
    )
    ON CONFLICT (provider, provider_id) DO UPDATE SET
      identity_data    = jsonb_build_object('sub', bdm_id::TEXT, 'email', 'bdm@1techlink.ng', 'email_verified', true),
      user_id          = bdm_id,
      last_sign_in_at  = now(),
      updated_at       = now();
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
    )
    ON CONFLICT (provider, provider_id) DO UPDATE SET
      identity_data    = jsonb_build_object('sub', support2_id::TEXT, 'email', 'support2@1techlink.ng', 'email_verified', true),
      user_id          = support2_id,
      last_sign_in_at  = now(),
      updated_at       = now();
  END IF;

  RAISE NOTICE 'Demo user auth fully reset: passwords re-hashed, identities force-updated.';

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Error in demo auth fix: %', SQLERRM;
END $$;
