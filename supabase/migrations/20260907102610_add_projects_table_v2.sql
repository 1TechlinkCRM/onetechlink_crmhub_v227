-- Migration: Add projects table (v2 - re-applying missing migration)
-- Timestamp: 20260907102610

CREATE TABLE IF NOT EXISTS public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_number TEXT UNIQUE,
  title TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'Management',
  assigned_to TEXT,
  department TEXT,
  priority TEXT NOT NULL DEFAULT 'Medium',
  status TEXT NOT NULL DEFAULT 'Backlog',
  due_date DATE,
  progress INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_projects_status ON public.projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_priority ON public.projects(priority);
CREATE INDEX IF NOT EXISTS idx_projects_created_by ON public.projects(created_by);
CREATE INDEX IF NOT EXISTS idx_projects_created_at ON public.projects(created_at);

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

-- All authenticated users can read/write projects (cross-user visibility)
DROP POLICY IF EXISTS "projects_all_authenticated" ON public.projects;
CREATE POLICY "projects_all_authenticated"
  ON public.projects
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Seed initial project data
DO $$
BEGIN
  INSERT INTO public.projects (title, source, assigned_to, department, priority, status, due_date, progress)
  VALUES
    ('Improve ticket response time SLA compliance', 'Analytics', 'Customer Care', 'Support', 'Critical', 'In Progress', '2026-09-25', 65),
    ('Redesign course enrollment landing page', 'PageSense', 'IT / Marketing', 'Marketing', 'High', 'In Progress', '2026-09-30', 40),
    ('Automate vendor onboarding email sequence', 'Survey Feedback', 'Digital Marketing', 'Marketing', 'Medium', 'Review', '2026-09-22', 90),
    ('Fix mobile app checkout flow bug', 'Support Ticket', 'IT Team', 'IT', 'Critical', 'Overdue', '2026-09-15', 30),
    ('Create Q3 performance analytics dashboard', 'Management', 'IT / Analytics', 'Management', 'High', 'In Progress', '2026-10-01', 55),
    ('Update FAQ section based on common tickets', 'Support Ticket', 'Customer Care', 'Support', 'Low', 'Backlog', '2026-10-10', 0)
  ON CONFLICT DO NOTHING;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Project seed data skipped: %', SQLERRM;
END $$;
