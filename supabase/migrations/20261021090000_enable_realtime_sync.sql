-- Enable realtime change broadcasts for all account, user and ticket tables
-- so every module stays synchronized across sessions and devices.
DO $$
DECLARE
  t TEXT;
  tables TEXT[] := ARRAY[
    'user_profiles',
    'tickets',
    'ticket_notes',
    'ticket_history',
    'ticket_attachments',
    'contacts',
    'vendors',
    'projects',
    'campaigns',
    'surveys',
    'social_posts',
    'chat_sessions',
    'account_activity_log',
    'agent_activity_log'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = t
    ) THEN
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_publication_tables
          WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
        ) THEN
          EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
        END IF;
        -- Full row data on UPDATE/DELETE so clients receive complete old/new values
        EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', t);
      EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Realtime setup skipped for %: %', t, SQLERRM;
      END;
    END IF;
  END LOOP;
END $$;
