-- Migration: Add surveys, contacts, and fix tickets RLS for cross-user visibility
-- Timestamp: 20260827110000

-- ─── SURVEYS TABLE ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.surveys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  survey_number TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  trigger_event TEXT NOT NULL DEFAULT 'Manual Send',
  status TEXT NOT NULL DEFAULT 'Draft',
  responses INTEGER NOT NULL DEFAULT 0,
  avg_score NUMERIC(3,1) NOT NULL DEFAULT 0,
  last_response_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_surveys_status ON public.surveys(status);
CREATE INDEX IF NOT EXISTS idx_surveys_created_by ON public.surveys(created_by);

ALTER TABLE public.surveys ENABLE ROW LEVEL SECURITY;

-- All authenticated users can read surveys (cross-user visibility)
DROP POLICY IF EXISTS "surveys_read_all" ON public.surveys;
CREATE POLICY "surveys_read_all"
  ON public.surveys
  FOR SELECT
  TO authenticated
  USING (true);

-- Authenticated users can insert surveys
DROP POLICY IF EXISTS "surveys_insert" ON public.surveys;
CREATE POLICY "surveys_insert"
  ON public.surveys
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Authenticated users can update surveys
DROP POLICY IF EXISTS "surveys_update" ON public.surveys;
CREATE POLICY "surveys_update"
  ON public.surveys
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Authenticated users can delete surveys
DROP POLICY IF EXISTS "surveys_delete" ON public.surveys;
CREATE POLICY "surveys_delete"
  ON public.surveys
  FOR DELETE
  TO authenticated
  USING (true);

-- ─── CONTACTS TABLE ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_number TEXT UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  contact_type TEXT NOT NULL DEFAULT 'Lead',
  status TEXT NOT NULL DEFAULT 'New',
  source TEXT DEFAULT 'Website',
  app_context TEXT DEFAULT 'General',
  notes TEXT,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contacts_contact_type ON public.contacts(contact_type);
CREATE INDEX IF NOT EXISTS idx_contacts_status ON public.contacts(status);
CREATE INDEX IF NOT EXISTS idx_contacts_app_context ON public.contacts(app_context);
CREATE INDEX IF NOT EXISTS idx_contacts_created_by ON public.contacts(created_by);

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

-- All authenticated users can read contacts (cross-user visibility)
DROP POLICY IF EXISTS "contacts_read_all" ON public.contacts;
CREATE POLICY "contacts_read_all"
  ON public.contacts
  FOR SELECT
  TO authenticated
  USING (true);

-- Authenticated users can insert contacts
DROP POLICY IF EXISTS "contacts_insert" ON public.contacts;
CREATE POLICY "contacts_insert"
  ON public.contacts
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Authenticated users can update contacts
DROP POLICY IF EXISTS "contacts_update" ON public.contacts;
CREATE POLICY "contacts_update"
  ON public.contacts
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Authenticated users can delete contacts
DROP POLICY IF EXISTS "contacts_delete" ON public.contacts;
CREATE POLICY "contacts_delete"
  ON public.contacts
  FOR DELETE
  TO authenticated
  USING (true);

-- ─── FIX TICKETS RLS (cross-user visibility) ─────────────────────────────────
-- Drop all existing ticket policies and replace with open authenticated access
DROP POLICY IF EXISTS "tickets_read_all" ON public.tickets;
DROP POLICY IF EXISTS "tickets_insert" ON public.tickets;
DROP POLICY IF EXISTS "tickets_update" ON public.tickets;
DROP POLICY IF EXISTS "tickets_delete" ON public.tickets;
DROP POLICY IF EXISTS "tickets_all_authenticated" ON public.tickets;
DROP POLICY IF EXISTS "allow_all_tickets" ON public.tickets;

CREATE POLICY "tickets_all_authenticated"
  ON public.tickets
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ─── FIX TICKET NOTES RLS ─────────────────────────────────────────────────────
DROP POLICY IF EXISTS "ticket_notes_all_authenticated" ON public.ticket_notes;
DROP POLICY IF EXISTS "allow_all_ticket_notes" ON public.ticket_notes;

CREATE POLICY "ticket_notes_all_authenticated"
  ON public.ticket_notes
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ─── SEED SURVEYS DATA ────────────────────────────────────────────────────────
DO $$
BEGIN
  INSERT INTO public.surveys (survey_number, title, trigger_event, status, responses, avg_score)
  VALUES
    ('SV001', 'Post-Support Satisfaction Survey', 'Ticket Closed', 'Active', 312, 4.2),
    ('SV002', 'Course Completion Feedback - Data Analytics', 'Course Completed', 'Active', 87, 4.5),
    ('SV003', 'Onboarding Experience Survey', 'Day 7 After Signup', 'Active', 145, 4.0),
    ('SV004', 'Product Satisfaction - Qwikkie App', 'Manual Send', 'Closed', 203, 3.8),
    ('SV005', 'Vendor Onboarding Experience', 'Vendor Activated', 'Active', 18, 4.3),
    ('SV006', 'NPS Survey - Q3 2026', 'Quarterly', 'Draft', 0, 0)
  ON CONFLICT (survey_number) DO NOTHING;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Survey seed data skipped: %', SQLERRM;
END $$;
