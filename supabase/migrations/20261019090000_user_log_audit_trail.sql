-- User Log audit trail: align account_activity_log with the app and auto-record
-- role changes, activation changes, profile updates and account deletions.
-- Rows are produced only by real actions (no seed data).

-- 1. Columns used by the app for "who performed the action"
ALTER TABLE public.account_activity_log
  ADD COLUMN IF NOT EXISTS performed_by_email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS performed_by_name TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_account_activity_log_target_user_id
  ON public.account_activity_log (target_user_id);

-- 2. Functions (before policies / triggers)
CREATE OR REPLACE FUNCTION public.audit_actor_info(p_actor UUID)
RETURNS TABLE(actor_name TEXT, actor_email TEXT, actor_role TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
  SELECT COALESCE(NULLIF(up.full_name, ''), up.email, 'System')::TEXT,
         COALESCE(up.email, '')::TEXT,
         COALESCE(up.role::TEXT, '')::TEXT
  FROM public.user_profiles up
  WHERE up.id = p_actor
  LIMIT 1;
$func$;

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
    -- Users updating their own temp-password flag is not an admin action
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

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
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

-- 3. RLS (SELECT / INSERT policies already exist; make sure they are present)
ALTER TABLE public.account_activity_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_read_activity_log" ON public.account_activity_log;
CREATE POLICY "admin_read_activity_log" ON public.account_activity_log
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "authenticated_insert_activity_log" ON public.account_activity_log;
CREATE POLICY "authenticated_insert_activity_log" ON public.account_activity_log
  FOR INSERT TO authenticated
  WITH CHECK (true);

-- 4. Triggers
DROP TRIGGER IF EXISTS trg_log_user_profile_update ON public.user_profiles;
CREATE TRIGGER trg_log_user_profile_update
  AFTER UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.log_user_profile_changes();

DROP TRIGGER IF EXISTS trg_log_user_profile_delete ON public.user_profiles;
CREATE TRIGGER trg_log_user_profile_delete
  BEFORE DELETE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.log_user_profile_changes();

-- 5. Realtime
DO $rt$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'account_activity_log'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.account_activity_log;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Could not add account_activity_log to realtime publication: %', SQLERRM;
END $rt$;
