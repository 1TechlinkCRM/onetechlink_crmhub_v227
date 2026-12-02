-- Repair migration: ensures public.agent_activity_log (and its triggers / RPC) exist.
-- Idempotent and safe to run even if 20261017090000_agent_activity_log.sql partially applied.
-- Rows are written ONLY by database triggers / RPC from real CRM actions (no seed data).

CREATE TABLE IF NOT EXISTS public.agent_activity_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  actor_name TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT '',
  activity_type TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  ticket_id UUID,
  ticket_number TEXT,
  customer_name TEXT,
  from_status TEXT,
  to_status TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_agent_activity_log_created_at ON public.agent_activity_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_activity_log_actor_id ON public.agent_activity_log(actor_id);
CREATE INDEX IF NOT EXISTS idx_agent_activity_log_type ON public.agent_activity_log(activity_type);
CREATE INDEX IF NOT EXISTS idx_agent_activity_log_ticket_id ON public.agent_activity_log(ticket_id);

ALTER TABLE public.agent_activity_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "agent_activity_log_select_authenticated" ON public.agent_activity_log;
CREATE POLICY "agent_activity_log_select_authenticated"
ON public.agent_activity_log
FOR SELECT
TO authenticated
USING (true);

-- Functions and triggers are created inside a DO block so each body is a single statement.
DO $outer$
BEGIN
  EXECUTE $body$
    CREATE OR REPLACE FUNCTION public.activity_actor_name(p_actor UUID)
    RETURNS TEXT
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS 'SELECT COALESCE(NULLIF(up.full_name, ''''), up.email, ''System'') FROM public.user_profiles up WHERE up.id = p_actor LIMIT 1'
  $body$;

  EXECUTE $body$
    CREATE OR REPLACE FUNCTION public.activity_actor_role(p_actor UUID)
    RETURNS TEXT
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public
    AS 'SELECT up.role::TEXT FROM public.user_profiles up WHERE up.id = p_actor LIMIT 1'
  $body$;

  EXECUTE $body$
    CREATE OR REPLACE FUNCTION public.log_ticket_activity()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $f$
    DECLARE
      v_actor UUID := auth.uid();
      v_name TEXT;
      v_role TEXT;
      v_assignee_name TEXT;
    BEGIN
      v_name := COALESCE(public.activity_actor_name(v_actor), 'System');
      v_role := COALESCE(public.activity_actor_role(v_actor), '');

      IF TG_OP = 'INSERT' THEN
        INSERT INTO public.agent_activity_log
          (actor_id, actor_name, actor_role, activity_type, description, ticket_id, ticket_number, customer_name, to_status)
        VALUES
          (v_actor, v_name, v_role, 'ticket_created',
           'Created ticket ' || NEW.ticket_number || ': ' || COALESCE(NEW.subject, ''),
           NEW.id, NEW.ticket_number, NEW.contact_name, NEW.status::TEXT);

        IF NEW.assigned_to IS NOT NULL THEN
          v_assignee_name := COALESCE(public.activity_actor_name(NEW.assigned_to), 'agent');
          INSERT INTO public.agent_activity_log
            (actor_id, actor_name, actor_role, activity_type, description, ticket_id, ticket_number, customer_name, details)
          VALUES
            (v_actor, v_name, v_role, 'assignment',
             'Assigned ticket ' || NEW.ticket_number || ' to ' || v_assignee_name,
             NEW.id, NEW.ticket_number, NEW.contact_name,
             jsonb_build_object('assigned_to', NEW.assigned_to, 'assigned_to_name', v_assignee_name));
        END IF;

        IF NEW.transferred_by IS NOT NULL THEN
          INSERT INTO public.agent_activity_log
            (actor_id, actor_name, actor_role, activity_type, description, ticket_id, ticket_number, customer_name)
          VALUES
            (NEW.transferred_by,
             COALESCE(public.activity_actor_name(NEW.transferred_by), v_name),
             COALESCE(public.activity_actor_role(NEW.transferred_by), v_role),
             'transfer',
             'Transferred ticket ' || NEW.ticket_number || ' to Head of Customer Care',
             NEW.id, NEW.ticket_number, NEW.contact_name);
        END IF;
        RETURN NEW;
      END IF;

      IF NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO public.agent_activity_log
          (actor_id, actor_name, actor_role, activity_type, description, ticket_id, ticket_number, customer_name, from_status, to_status)
        VALUES
          (v_actor, v_name, v_role,
           CASE NEW.status::TEXT
             WHEN 'Escalated' THEN 'escalation'
             WHEN 'Resolved' THEN 'resolution'
             WHEN 'Closed' THEN 'closure'
             ELSE 'status_change'
           END,
           CASE NEW.status::TEXT
             WHEN 'Escalated' THEN 'Escalated ticket ' || NEW.ticket_number
             WHEN 'Resolved' THEN 'Resolved ticket ' || NEW.ticket_number
             WHEN 'Closed' THEN 'Closed ticket ' || NEW.ticket_number
             ELSE 'Changed status of ' || NEW.ticket_number || ' from ' || COALESCE(OLD.status::TEXT, '-') || ' to ' || COALESCE(NEW.status::TEXT, '-')
           END,
           NEW.id, NEW.ticket_number, NEW.contact_name, OLD.status::TEXT, NEW.status::TEXT);
      END IF;

      IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to AND NEW.assigned_to IS NOT NULL THEN
        v_assignee_name := COALESCE(public.activity_actor_name(NEW.assigned_to), 'agent');
        INSERT INTO public.agent_activity_log
          (actor_id, actor_name, actor_role, activity_type, description, ticket_id, ticket_number, customer_name, details)
        VALUES
          (v_actor, v_name, v_role, 'assignment',
           'Assigned ticket ' || NEW.ticket_number || ' to ' || v_assignee_name,
           NEW.id, NEW.ticket_number, NEW.contact_name,
           jsonb_build_object('assigned_to', NEW.assigned_to, 'assigned_to_name', v_assignee_name));
      END IF;

      IF NEW.transferred_to_admin_at IS DISTINCT FROM OLD.transferred_to_admin_at AND NEW.transferred_to_admin_at IS NOT NULL THEN
        INSERT INTO public.agent_activity_log
          (actor_id, actor_name, actor_role, activity_type, description, ticket_id, ticket_number, customer_name)
        VALUES
          (v_actor, v_name, v_role, 'transfer',
           'Transferred ticket ' || NEW.ticket_number || ' to Head of Customer Care',
           NEW.id, NEW.ticket_number, NEW.contact_name);
      END IF;

      RETURN NEW;
    END;
    $f$
  $body$;

  EXECUTE $body$
    CREATE OR REPLACE FUNCTION public.log_ticket_note_activity()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $f$
    DECLARE
      v_ticket_number TEXT;
      v_customer TEXT;
      v_role TEXT;
    BEGIN
      SELECT t.ticket_number, t.contact_name INTO v_ticket_number, v_customer
      FROM public.tickets t WHERE t.id = NEW.ticket_id LIMIT 1;

      v_role := COALESCE(public.activity_actor_role(NEW.author_id), '');

      INSERT INTO public.agent_activity_log
        (actor_id, actor_name, actor_role, activity_type, description, ticket_id, ticket_number, customer_name, details)
      VALUES
        (NEW.author_id,
         COALESCE(NULLIF(NEW.author_name, ''), public.activity_actor_name(NEW.author_id), 'Agent'),
         v_role,
         CASE WHEN COALESCE(NEW.is_internal, true) THEN 'note' ELSE 'customer_reply' END,
         CASE WHEN COALESCE(NEW.is_internal, true)
              THEN 'Added internal note on ' || COALESCE(v_ticket_number, 'ticket')
              ELSE 'Replied to customer on ' || COALESCE(v_ticket_number, 'ticket') END,
         NEW.ticket_id, v_ticket_number, v_customer,
         jsonb_build_object('excerpt', LEFT(COALESCE(NEW.content, ''), 140)));
      RETURN NEW;
    END;
    $f$
  $body$;

  EXECUTE $body$
    CREATE OR REPLACE FUNCTION public.log_agent_session(p_event TEXT)
    RETURNS VOID
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $f$
    DECLARE
      v_actor UUID := auth.uid();
    BEGIN
      IF v_actor IS NULL THEN
        RETURN;
      END IF;
      IF p_event NOT IN ('login', 'logout') THEN
        RETURN;
      END IF;
      INSERT INTO public.agent_activity_log
        (actor_id, actor_name, actor_role, activity_type, description)
      VALUES
        (v_actor,
         COALESCE(public.activity_actor_name(v_actor), 'User'),
         COALESCE(public.activity_actor_role(v_actor), ''),
         p_event,
         CASE WHEN p_event = 'login' THEN 'Logged in' ELSE 'Logged out' END);
    END;
    $f$
  $body$;

  EXECUTE 'GRANT EXECUTE ON FUNCTION public.log_agent_session(TEXT) TO authenticated';

  EXECUTE 'DROP TRIGGER IF EXISTS trg_log_ticket_activity ON public.tickets';
  EXECUTE 'CREATE TRIGGER trg_log_ticket_activity AFTER INSERT OR UPDATE ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.log_ticket_activity()';

  EXECUTE 'DROP TRIGGER IF EXISTS trg_log_ticket_note_activity ON public.ticket_notes';
  EXECUTE 'CREATE TRIGGER trg_log_ticket_note_activity AFTER INSERT ON public.ticket_notes FOR EACH ROW EXECUTE FUNCTION public.log_ticket_note_activity()';
END $outer$;

DO $rt$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'agent_activity_log'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_activity_log;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Could not add agent_activity_log to realtime publication: %', SQLERRM;
END $rt$;
