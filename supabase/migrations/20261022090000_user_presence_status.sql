-- Real-time user presence status (Online / Busy / Offline) shared across devices and modules.
CREATE TABLE IF NOT EXISTS public.user_presence (
    user_id UUID PRIMARY KEY REFERENCES public.user_profiles(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'Offline',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_presence_status ON public.user_presence(status);

ALTER TABLE public.user_presence ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "presence_read_authenticated" ON public.user_presence;
CREATE POLICY "presence_read_authenticated" ON public.user_presence
FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "presence_insert_own" ON public.user_presence;
CREATE POLICY "presence_insert_own" ON public.user_presence
FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "presence_update_own" ON public.user_presence;
CREATE POLICY "presence_update_own" ON public.user_presence
FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "presence_delete_own" ON public.user_presence;
CREATE POLICY "presence_delete_own" ON public.user_presence
FOR DELETE TO authenticated USING (user_id = auth.uid());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'user_presence'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_presence;
  END IF;
  ALTER TABLE public.user_presence REPLICA IDENTITY FULL;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Realtime setup skipped for user_presence: %', SQLERRM;
END $$;
