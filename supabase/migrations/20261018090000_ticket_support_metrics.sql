-- Ticket support metrics: category, first response, resolution time and CSAT.
-- Columns are nullable and only filled from real actions (no seed data).

ALTER TABLE public.tickets
ADD COLUMN IF NOT EXISTS category TEXT;

ALTER TABLE public.tickets
ADD COLUMN IF NOT EXISTS first_response_at TIMESTAMPTZ;

ALTER TABLE public.tickets
ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;

ALTER TABLE public.tickets
ADD COLUMN IF NOT EXISTS csat_score INTEGER;

CREATE INDEX IF NOT EXISTS idx_tickets_created_at ON public.tickets(created_at);
CREATE INDEX IF NOT EXISTS idx_tickets_assigned_to ON public.tickets(assigned_to);

DO $outer$
BEGIN
  EXECUTE $body$
    CREATE OR REPLACE FUNCTION public.stamp_ticket_metrics()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    AS $f$
    BEGIN
      IF NEW.first_response_at IS NULL
         AND NEW.assigned_to IS NOT NULL
         AND NEW.status::TEXT IN ('In Progress', 'Resolved', 'Closed', 'Escalated') THEN
        NEW.first_response_at := CURRENT_TIMESTAMP;
      END IF;

      IF NEW.status::TEXT IN ('Resolved', 'Closed') THEN
        IF NEW.resolved_at IS NULL THEN
          NEW.resolved_at := CURRENT_TIMESTAMP;
        END IF;
      ELSE
        NEW.resolved_at := NULL;
      END IF;

      RETURN NEW;
    END;
    $f$
  $body$;
END
$outer$;

DROP TRIGGER IF EXISTS trg_stamp_ticket_metrics ON public.tickets;
CREATE TRIGGER trg_stamp_ticket_metrics
BEFORE INSERT OR UPDATE ON public.tickets
FOR EACH ROW EXECUTE FUNCTION public.stamp_ticket_metrics();

DO $outer$
BEGIN
  EXECUTE $body$
    CREATE OR REPLACE FUNCTION public.stamp_first_response_from_note()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $f$
    BEGIN
      UPDATE public.tickets
      SET first_response_at = CURRENT_TIMESTAMP
      WHERE id = NEW.ticket_id
        AND first_response_at IS NULL;
      RETURN NEW;
    END;
    $f$
  $body$;
END
$outer$;

DROP TRIGGER IF EXISTS trg_stamp_first_response_from_note ON public.ticket_notes;
CREATE TRIGGER trg_stamp_first_response_from_note
AFTER INSERT ON public.ticket_notes
FOR EACH ROW EXECUTE FUNCTION public.stamp_first_response_from_note();

-- Backfill resolution time for tickets that are already resolved or closed.
UPDATE public.tickets
SET resolved_at = updated_at
WHERE resolved_at IS NULL
  AND status::TEXT IN ('Resolved', 'Closed');

-- Backfill first response for tickets already assigned and worked.
UPDATE public.tickets
SET first_response_at = COALESCE(assigned_at, updated_at)
WHERE first_response_at IS NULL
  AND assigned_to IS NOT NULL
  AND status::TEXT IN ('In Progress', 'Resolved', 'Closed', 'Escalated');
