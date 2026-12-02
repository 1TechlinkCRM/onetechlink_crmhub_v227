-- User Log sync fixes:
--  * Account deletes performed through the server API (service role, no auth.uid()) are logged
--    by the API with the real actor, so the trigger skips them to avoid "System" duplicates.
--  * A user changing their own temporary password (is_temp_password true -> false) is logged.
--  * Realtime now delivers full rows for UPDATE/DELETE as well.

CREATE OR REPLACE FUNCTION public.log_user_profile_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_actor UUID := auth.uid();
  v_name TEXT := 'System';
  v_email TEXT := '';
  v_role TEXT := '';
  v_exists BOOLEAN := FALSE;
BEGIN
  IF v_actor IS NOT NULL THEN
    SELECT a.actor_name, a.actor_email, a.actor_role
      INTO v_name, v_email, v_role
    FROM public.audit_actor_info(v_actor) a
    LIMIT 1;
    v_exists := FOUND;
    IF NOT v_exists THEN
      v_actor := NULL;
      v_name := 'System';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      INSERT INTO public.account_activity_log
        (actor_id, actor_name, actor_role, performed_by_name, performed_by_email,
         action_type, target_user_id, target_user_name, target_user_email, details)
      VALUES
        (v_actor, v_name, v_role, v_name, v_email,
         'role_changed', NEW.id, COALESCE(NEW.full_name, ''), COALESCE(NEW.email, ''),
         jsonb_build_object(
           'message', 'Role changed from "' || OLD.role::TEXT || '" to "' || NEW.role::TEXT || '"',
           'previous_role', OLD.role::TEXT, 'new_role', NEW.role::TEXT));
    END IF;

    IF COALESCE(OLD.is_active, TRUE) IS DISTINCT FROM COALESCE(NEW.is_active, TRUE) THEN
      INSERT INTO public.account_activity_log
        (actor_id, actor_name, actor_role, performed_by_name, performed_by_email,
         action_type, target_user_id, target_user_name, target_user_email, details)
      VALUES
        (v_actor, v_name, v_role, v_name, v_email,
         CASE WHEN COALESCE(NEW.is_active, TRUE) THEN 'account_reactivated' ELSE 'account_deactivated' END,
         NEW.id, COALESCE(NEW.full_name, ''), COALESCE(NEW.email, ''),
         jsonb_build_object(
           'message', CASE WHEN COALESCE(NEW.is_active, TRUE) THEN 'Account reactivated' ELSE 'Account deactivated' END));
    END IF;

    IF NEW.full_name IS DISTINCT FROM OLD.full_name
       OR NEW.brand IS DISTINCT FROM OLD.brand
       OR NEW.department IS DISTINCT FROM OLD.department
       OR NEW.avatar_url IS DISTINCT FROM OLD.avatar_url THEN
      INSERT INTO public.account_activity_log
        (actor_id, actor_name, actor_role, performed_by_name, performed_by_email,
         action_type, target_user_id, target_user_name, target_user_email, details)
      VALUES
        (v_actor, v_name, v_role, v_name, v_email,
         'profile_updated', NEW.id, COALESCE(NEW.full_name, ''), COALESCE(NEW.email, ''),
         jsonb_build_object(
           'message', 'Profile updated',
           'previous', jsonb_build_object('full_name', OLD.full_name, 'brand', OLD.brand, 'department', OLD.department),
           'current', jsonb_build_object('full_name', NEW.full_name, 'brand', NEW.brand, 'department', NEW.department)));
    END IF;

    -- User replaced their temporary password with their own
    IF COALESCE(OLD.is_temp_password, FALSE) = TRUE AND COALESCE(NEW.is_temp_password, FALSE) = FALSE
       AND v_actor IS NOT NULL AND v_actor = NEW.id THEN
      INSERT INTO public.account_activity_log
        (actor_id, actor_name, actor_role, performed_by_name, performed_by_email,
         action_type, target_user_id, target_user_name, target_user_email, details)
      VALUES
        (v_actor, v_name, v_role, v_name, v_email,
         'password_changed', NEW.id, COALESCE(NEW.full_name, ''), COALESCE(NEW.email, ''),
         jsonb_build_object('message', 'User changed their temporary password'));
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    -- Server-side deletes (no authenticated actor) are logged by the API with the real actor
    IF v_actor IS NULL THEN
      RETURN OLD;
    END IF;
    INSERT INTO public.account_activity_log
      (actor_id, actor_name, actor_role, performed_by_name, performed_by_email,
       action_type, target_user_id, target_user_name, target_user_email, details)
    VALUES
      (v_actor, v_name, v_role, v_name, v_email,
       'account_deleted', NULL, COALESCE(OLD.full_name, ''), COALESCE(OLD.email, ''),
       jsonb_build_object('message', 'Account deleted', 'role', OLD.role::TEXT, 'deleted_user_id', OLD.id));
    RETURN OLD;
  END IF;

  RETURN NULL;
EXCEPTION
  WHEN OTHERS THEN
    -- Auditing must never block the underlying action
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
END;
$func$;

ALTER TABLE public.account_activity_log REPLICA IDENTITY FULL;
