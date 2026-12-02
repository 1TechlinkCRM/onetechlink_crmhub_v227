-- Record Logged In / Logged Out events in account_activity_log so they show in the
-- System Admin User Log. Extends log_agent_session (called on every CRM login/logout)
-- to also write a row to account_activity_log. Rows come only from real login/logout actions.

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

      v_name := COALESCE(public.activity_actor_name(v_actor), 'User');
      v_role := COALESCE(public.activity_actor_role(v_actor), '');

      -- Existing behaviour: agent activity log (Agent Performance)
      INSERT INTO public.agent_activity_log
        (actor_id, actor_name, actor_role, activity_type, description)
      VALUES
        (v_actor, v_name, v_role, p_event,
         CASE WHEN p_event = 'login' THEN 'Logged in' ELSE 'Logged out' END);

      -- System Admin User Log
      SELECT COALESCE(up.email, '') INTO v_email
      FROM public.user_profiles up WHERE up.id = v_actor LIMIT 1;

      INSERT INTO public.account_activity_log
        (actor_id, actor_name, actor_role, performed_by_name, performed_by_email,
         action_type, target_user_id, target_user_name, target_user_email, details)
      VALUES
        (v_actor, v_name, v_role, v_name, COALESCE(v_email, ''),
         CASE WHEN p_event = 'login' THEN 'logged_in' ELSE 'logged_out' END,
         v_actor, v_name, COALESCE(v_email, ''),
         jsonb_build_object('message', CASE WHEN p_event = 'login' THEN 'User logged in' ELSE 'User logged out' END));
    EXCEPTION
      WHEN OTHERS THEN
        -- Auditing must never block login / logout
        RETURN;
    END;
    $f$
  $body$;

  EXECUTE 'GRANT EXECUTE ON FUNCTION public.log_agent_session(TEXT) TO authenticated';
END $outer$;
