-- Fix ticket response/resolution timestamps.
-- Root causes:
--  1) stamp_ticket_metrics set first_response_at merely when a ticket was assigned/status changed
--     (not an actual human reply), and the earlier backfills copied updated_at into
--     first_response_at / resolved_at, producing values like 194h.
--  2) stamp_first_response_from_note stamped on ANY note, including system/automated notes.
-- Fix: first_response_at is stamped only from a human agent note (author_id present,
-- not a system note); resolved_at only when status moves to Resolved/Closed.

DO $outer$
BEGIN
  EXECUTE $body$
    CREATE OR REPLACE FUNCTION public.stamp_ticket_metrics()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    AS $f$
    BEGIN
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
      IF NEW.author_id IS NOT NULL
         AND COALESCE(LOWER(NEW.author_name), '') NOT IN ('system', 'automation', 'bot') THEN
        UPDATE public.tickets
        SET first_response_at = COALESCE(NEW.created_at, CURRENT_TIMESTAMP)
        WHERE id = NEW.ticket_id
          AND first_response_at IS NULL;
      END IF;
      RETURN NEW;
    END;
    $f$
  $body$;
END
$outer$;

-- Re-derive first_response_at from the earliest real human note (deduplicated by MIN).
UPDATE public.tickets t
SET first_response_at = n.first_note
FROM (
  SELECT ticket_id, MIN(created_at) AS first_note
  FROM public.ticket_notes
  WHERE author_id IS NOT NULL
    AND COALESCE(LOWER(author_name), '') NOT IN ('system', 'automation', 'bot')
  GROUP BY ticket_id
) n
WHERE n.ticket_id = t.id
  AND (t.first_response_at IS NULL OR t.first_response_at <> n.first_note);

-- Tickets with no human note have no genuine response: clear placeholder values.
UPDATE public.tickets t
SET first_response_at = NULL
WHERE t.first_response_at IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.ticket_notes n
    WHERE n.ticket_id = t.id
      AND n.author_id IS NOT NULL
      AND COALESCE(LOWER(n.author_name), '') NOT IN ('system', 'automation', 'bot')
  );

-- Resolution: where resolved_at is just a late edit timestamp, re-anchor to the last
-- ticket_history entry that records resolution; otherwise leave for exclusion in reports.
UPDATE public.tickets t
SET resolved_at = h.resolved_ts
FROM (
  SELECT ticket_id, MAX(created_at) AS resolved_ts
  FROM public.ticket_history
  WHERE LOWER(action) LIKE '%resolved%' OR LOWER(action) LIKE '%closed%'
  GROUP BY ticket_id
) h
WHERE h.ticket_id = t.id
  AND t.status::TEXT IN ('Resolved', 'Closed')
  AND t.resolved_at IS NOT NULL
  AND t.resolved_at = t.updated_at
  AND h.resolved_ts >= t.created_at
  AND h.resolved_ts < t.resolved_at;

-- Invalid timestamps (before ticket creation) cannot be trusted: null them so they are excluded.
UPDATE public.tickets SET first_response_at = NULL
WHERE first_response_at IS NOT NULL AND first_response_at < created_at;

UPDATE public.tickets SET resolved_at = NULL
WHERE resolved_at IS NOT NULL AND resolved_at < created_at
  AND status::TEXT IN ('Resolved', 'Closed');

NOTIFY pgrst, 'reload schema';
