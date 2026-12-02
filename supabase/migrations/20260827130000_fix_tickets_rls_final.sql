-- Migration: Final fix for tickets RLS - ensure all authenticated users can insert tickets
-- Timestamp: 20260827130000

-- Drop every possible ticket policy name that may exist (idempotent)
DROP POLICY IF EXISTS "tickets_read_all" ON public.tickets;
DROP POLICY IF EXISTS "tickets_insert" ON public.tickets;
DROP POLICY IF EXISTS "tickets_update" ON public.tickets;
DROP POLICY IF EXISTS "tickets_delete" ON public.tickets;
DROP POLICY IF EXISTS "tickets_all_authenticated" ON public.tickets;
DROP POLICY IF EXISTS "allow_all_tickets" ON public.tickets;
DROP POLICY IF EXISTS "tickets_select" ON public.tickets;
DROP POLICY IF EXISTS "tickets_select_all" ON public.tickets;
DROP POLICY IF EXISTS "tickets_insert_authenticated" ON public.tickets;
DROP POLICY IF EXISTS "tickets_update_authenticated" ON public.tickets;
DROP POLICY IF EXISTS "tickets_delete_authenticated" ON public.tickets;
DROP POLICY IF EXISTS "tickets_own" ON public.tickets;
DROP POLICY IF EXISTS "tickets_created_by" ON public.tickets;
DROP POLICY IF EXISTS "tickets_open_access" ON public.tickets;
DROP POLICY IF EXISTS "tickets_full_access" ON public.tickets;

-- Ensure RLS is enabled
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;

-- Create a single permissive policy for all authenticated users
CREATE POLICY "tickets_full_access"
  ON public.tickets
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Also fix ticket_notes and ticket_history with the same approach
DROP POLICY IF EXISTS "ticket_notes_all_authenticated" ON public.ticket_notes;
DROP POLICY IF EXISTS "allow_all_ticket_notes" ON public.ticket_notes;
DROP POLICY IF EXISTS "ticket_notes_full_access" ON public.ticket_notes;
DROP POLICY IF EXISTS "ticket_notes_read_all" ON public.ticket_notes;
DROP POLICY IF EXISTS "ticket_notes_insert" ON public.ticket_notes;
DROP POLICY IF EXISTS "ticket_notes_update" ON public.ticket_notes;
DROP POLICY IF EXISTS "ticket_notes_delete" ON public.ticket_notes;

ALTER TABLE public.ticket_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ticket_notes_full_access"
  ON public.ticket_notes
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "ticket_history_all_authenticated" ON public.ticket_history;
DROP POLICY IF EXISTS "allow_all_ticket_history" ON public.ticket_history;
DROP POLICY IF EXISTS "ticket_history_full_access" ON public.ticket_history;
DROP POLICY IF EXISTS "ticket_history_read_all" ON public.ticket_history;
DROP POLICY IF EXISTS "ticket_history_insert" ON public.ticket_history;
DROP POLICY IF EXISTS "ticket_history_update" ON public.ticket_history;
DROP POLICY IF EXISTS "ticket_history_delete" ON public.ticket_history;

ALTER TABLE public.ticket_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ticket_history_full_access"
  ON public.ticket_history
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
