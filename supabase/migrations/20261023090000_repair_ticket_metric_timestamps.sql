-- Repair inflated response/resolution timestamps created by the earlier backfill.
-- The backfill copied updated_at into first_response_at / resolved_at, so tickets
-- that were merely edited days later appeared to take days to answer or resolve.
-- Real events (agent notes, status changes) keep stamping these columns via triggers.

-- First response: use the earliest internal note by an agent when one exists,
-- otherwise fall back to the assignment time (never a later edit timestamp).
UPDATE public.tickets t
SET first_response_at = COALESCE(
  (SELECT MIN(n.created_at) FROM public.ticket_notes n WHERE n.ticket_id = t.id),
  t.assigned_at
)
WHERE t.assigned_to IS NOT NULL
  AND t.first_response_at IS NOT NULL
  AND t.assigned_at IS NOT NULL
  AND t.first_response_at = t.updated_at
  AND t.first_response_at - t.assigned_at > INTERVAL '24 hours';

-- Resolution: tickets whose resolved_at is just a late edit timestamp are
-- re-anchored to the earliest note after assignment, else the assignment time.
UPDATE public.tickets t
SET resolved_at = COALESCE(
  (SELECT MAX(n.created_at) FROM public.ticket_notes n WHERE n.ticket_id = t.id),
  t.assigned_at,
  t.created_at
)
WHERE t.status::TEXT IN ('Resolved', 'Closed')
  AND t.resolved_at IS NOT NULL
  AND t.resolved_at = t.updated_at
  AND COALESCE(t.assigned_at, t.created_at) IS NOT NULL
  AND t.resolved_at - COALESCE(t.assigned_at, t.created_at) > INTERVAL '24 hours';

NOTIFY pgrst, 'reload schema';
