-- Migration: Create chat_sessions table (v2 - retry after failed migration)
-- Timestamp: 20260907160000

CREATE TABLE IF NOT EXISTS public.chat_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT NOT NULL UNIQUE,
  visitor TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'Website',
  status TEXT NOT NULL DEFAULT 'Active',
  agent TEXT NOT NULL DEFAULT 'Unassigned',
  start_time TEXT NOT NULL DEFAULT '',
  duration TEXT NOT NULL DEFAULT '0m',
  messages INTEGER NOT NULL DEFAULT 0,
  converted_to_ticket BOOLEAN NOT NULL DEFAULT FALSE,
  ticket_id TEXT,
  brand TEXT NOT NULL DEFAULT '1Tech Academy',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Enable RLS
ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;

-- RLS Policies (idempotent)
DROP POLICY IF EXISTS "chat_sessions_select" ON public.chat_sessions;
CREATE POLICY "chat_sessions_select" ON public.chat_sessions
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "chat_sessions_insert" ON public.chat_sessions;
CREATE POLICY "chat_sessions_insert" ON public.chat_sessions
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "chat_sessions_update" ON public.chat_sessions;
CREATE POLICY "chat_sessions_update" ON public.chat_sessions
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "chat_sessions_delete" ON public.chat_sessions;
CREATE POLICY "chat_sessions_delete" ON public.chat_sessions
  FOR DELETE TO authenticated USING (true);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_chat_sessions_brand ON public.chat_sessions(brand);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_status ON public.chat_sessions(status);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_created_at ON public.chat_sessions(created_at DESC);

-- Seed initial chat sessions
INSERT INTO public.chat_sessions (session_id, visitor, channel, status, agent, start_time, duration, messages, converted_to_ticket, ticket_id, brand)
VALUES
  ('LC001', 'Emeka O.', 'Website', 'Active', 'Ngozi Eze', '09:02', '8m', 14, FALSE, NULL, '1Tech Academy'),
  ('LC002', 'Fatima B.', 'App', 'Active', 'Adaeze Okonkwo', '09:10', '3m', 6, FALSE, NULL, 'Qwikkie'),
  ('LC003', 'Visitor #4821', 'Website', 'Bot', 'Chatbot', '09:14', '1m', 4, FALSE, NULL, '1Tech Academy'),
  ('LC004', 'Chukwudi N.', 'Website', 'Queued', 'Unassigned', '09:15', '2m', 0, FALSE, NULL, 'Qwikkie'),
  ('LC005', 'Aisha M.', 'App', 'Closed', 'Ngozi Eze', '08:45', '12m', 22, TRUE, 'TKT-0841', '1Tech Academy'),
  ('LC006', 'Tunde B.', 'Website', 'Closed', 'Adaeze Okonkwo', '08:30', '7m', 11, FALSE, NULL, 'Qwikkie'),
  ('LC007', 'fatima_bello_ng', 'Instagram', 'Active', 'Ngozi Eze', '09:18', '5m', 8, FALSE, NULL, '1Tech Academy'),
  ('LC008', 'Chukwudi Nwosu', 'Facebook', 'Queued', 'Unassigned', '09:20', '1m', 3, FALSE, NULL, 'Qwikkie'),
  ('LC009', '@qwikkie_user', 'X', 'Active', 'Emeka Obi', '09:05', '15m', 19, FALSE, NULL, 'Qwikkie')
ON CONFLICT (session_id) DO NOTHING;
