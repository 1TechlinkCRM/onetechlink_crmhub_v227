-- Harden Logged In / Logged Out recording for the System Admin User Log.
-- Each insert is isolated in its own sub-block so a failure in one table can never
-- roll back the other, and the User Log row is always attempted first.
-- Rows come only from real login/logout actions (no seed data).

DO $outer$
BEGIN
  EXECUTE $body$
    CREATE OR REPLACE FUNCTION public.log_agent_session(p_event TEXT)
    RETURNS VOID
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $f$
    DECLARE
      v_actor UUID := auth.uid();
      v_name TEXT;
      v_email TEXT;
      v_role TEXT;
    BEGIN
      IF v_actor IS NULL THEN
        RETURN;
      END IF;
      IF p_event NOT IN ('login', 'logout') THEN
        RETURN;
      END IF;

      BEGIN
        SELECT COALESCE(NULLIF(up.full_name, ''), up.email, 'User'),
               COALESCE(up.role::TEXT, ''),
               COALESCE(up.email, '')
          INTO v_name, v_role, v_email
        FROM public.user_profiles up WHERE up.id = v_actor LIMIT 1;
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;

      v_name := COALESCE(v_name, 'User');
      v_role := COALESCE(v_role, '');
      v_email := COALESCE(v_email, '');

      -- 1. System Admin User Log (independent sub-block)
      BEGIN
        INSERT INTO public.account_activity_log
          (actor_id, actor_name, actor_role, performed_by_name, performed_by_email,
           action_type, target_user_id, target_user_name, target_user_email, details)
        VALUES
          (v_actor, v_name, v_role, v_name, v_email,
           CASE WHEN p_event = 'login' THEN 'logged_in' ELSE 'logged_out' END,
           v_actor, v_name, v_email,
           jsonb_build_object('message', CASE WHEN p_event = 'login' THEN 'User logged in' ELSE 'User logged out' END));
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'log_agent_session: account_activity_log insert failed: %', SQLERRM;
      END;

      -- 2. Agent Performance activity log (independent sub-block)
      BEGIN
        INSERT INTO public.agent_activity_log
          (actor_id, actor_name, actor_role, activity_type, description)
        VALUES
          (v_actor, v_name, v_role, p_event,
           CASE WHEN p_event = 'login' THEN 'Logged in' ELSE 'Logged out' END);
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'log_agent_session: agent_activity_log insert failed: %', SQLERRM;
      END;
    END;
    $f$
  $body$;

  EXECUTE 'GRANT EXECUTE ON FUNCTION public.log_agent_session(TEXT) TO authenticated';
END $outer$;

NOTIFY pgrst, 'reload schema';
