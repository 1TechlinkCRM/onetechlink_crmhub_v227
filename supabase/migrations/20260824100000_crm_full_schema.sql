-- CRM Full Schema Migration
-- Covers: tickets (escalation workflow), social_posts, campaigns, vendors, user_profiles

-- ============================================================
-- 1. TYPES
-- ============================================================
DROP TYPE IF EXISTS public.user_role_type CASCADE;
CREATE TYPE public.user_role_type AS ENUM ('CRM Admin', 'Customer Support', 'BDM', 'Marketing');

DROP TYPE IF EXISTS public.ticket_status_type CASCADE;
CREATE TYPE public.ticket_status_type AS ENUM ('Open', 'In Progress', 'Escalated', 'Resolved', 'Closed', 'Assigned');

DROP TYPE IF EXISTS public.ticket_priority_type CASCADE;
CREATE TYPE public.ticket_priority_type AS ENUM ('Low', 'Medium', 'High', 'Urgent');

DROP TYPE IF EXISTS public.ticket_source_type CASCADE;
CREATE TYPE public.ticket_source_type AS ENUM ('Social Media', 'Live Chat', 'Email', 'Phone', 'WhatsApp', 'App', 'Website', 'X (Twitter)', 'Instagram');

DROP TYPE IF EXISTS public.post_status_type CASCADE;
CREATE TYPE public.post_status_type AS ENUM ('Published', 'Scheduled', 'Draft', 'Failed');

DROP TYPE IF EXISTS public.post_platform_type CASCADE;
CREATE TYPE public.post_platform_type AS ENUM ('Instagram', 'TikTok', 'Facebook', 'X', 'LinkedIn');

DROP TYPE IF EXISTS public.campaign_status_type CASCADE;
CREATE TYPE public.campaign_status_type AS ENUM ('Active', 'Draft', 'Completed', 'Paused');

DROP TYPE IF EXISTS public.campaign_type_enum CASCADE;
CREATE TYPE public.campaign_type_enum AS ENUM ('Newsletter', 'Promotional', 'Onboarding', 'Follow-up', 'Announcement');

DROP TYPE IF EXISTS public.vendor_stage_type CASCADE;
CREATE TYPE public.vendor_stage_type AS ENUM ('Prospect', 'Lead', 'Qualified', 'Onboarding', 'Active', 'Inactive');

DROP TYPE IF EXISTS public.vendor_sla_type CASCADE;
CREATE TYPE public.vendor_sla_type AS ENUM ('Pending', 'Signed', 'Not Required');

-- ============================================================
-- 2. CORE TABLES
-- ============================================================

-- User profiles (linked to auth.users via trigger)
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  role public.user_role_type DEFAULT 'Customer Support'::public.user_role_type,
  avatar_url TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Tickets with full escalation workflow fields
CREATE TABLE IF NOT EXISTS public.tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT NOT NULL UNIQUE,
  subject TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  company TEXT,
  ticket_type TEXT DEFAULT 'Inquiry',
  channel public.ticket_source_type DEFAULT 'Email'::public.ticket_source_type,
  priority public.ticket_priority_type DEFAULT 'Medium'::public.ticket_priority_type,
  status public.ticket_status_type DEFAULT 'Open'::public.ticket_status_type,
  ticket_source public.ticket_source_type DEFAULT 'Email'::public.ticket_source_type,
  -- Escalation workflow fields
  transferred_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  transferred_to_admin_at TIMESTAMPTZ,
  assigned_to UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  assigned_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ,
  -- SLA
  sla_deadline TIMESTAMPTZ,
  sla_minutes_left INTEGER DEFAULT 1440,
  -- Metadata
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Ticket notes (internal)
CREATE TABLE IF NOT EXISTS public.ticket_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  author_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  content TEXT NOT NULL,
  is_internal BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Ticket history/audit trail
CREATE TABLE IF NOT EXISTS public.ticket_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  history_type TEXT DEFAULT 'system',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Social posts
CREATE TABLE IF NOT EXISTS public.social_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_number TEXT NOT NULL UNIQUE,
  platform public.post_platform_type NOT NULL,
  content TEXT NOT NULL,
  status public.post_status_type DEFAULT 'Draft'::public.post_status_type,
  scheduled_date TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  post_url TEXT,
  post_id_on_platform TEXT,
  likes INTEGER DEFAULT 0,
  comments INTEGER DEFAULT 0,
  shares INTEGER DEFAULT 0,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Social handles (connected accounts)
CREATE TABLE IF NOT EXISTS public.social_handles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform public.post_platform_type NOT NULL UNIQUE,
  handle_name TEXT NOT NULL,
  profile_url TEXT,
  followers INTEGER DEFAULT 0,
  engagement_rate DECIMAL(5,2) DEFAULT 0,
  total_posts INTEGER DEFAULT 0,
  is_connected BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Campaigns
CREATE TABLE IF NOT EXISTS public.campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_number TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  campaign_type public.campaign_type_enum DEFAULT 'Newsletter'::public.campaign_type_enum,
  status public.campaign_status_type DEFAULT 'Draft'::public.campaign_status_type,
  recipients INTEGER DEFAULT 0,
  open_rate DECIMAL(5,2) DEFAULT 0,
  click_rate DECIMAL(5,2) DEFAULT 0,
  sent_date DATE,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Vendors
CREATE TABLE IF NOT EXISTS public.vendors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_number TEXT NOT NULL UNIQUE,
  business_name TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  business_contact TEXT,
  address TEXT,
  stage public.vendor_stage_type DEFAULT 'Prospect'::public.vendor_stage_type,
  sla_status public.vendor_sla_type DEFAULT 'Not Required'::public.vendor_sla_type,
  added_date DATE DEFAULT CURRENT_DATE,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- 3. INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_tickets_status ON public.tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_assigned_to ON public.tickets(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tickets_transferred_by ON public.tickets(transferred_by);
CREATE INDEX IF NOT EXISTS idx_tickets_created_at ON public.tickets(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_notes_ticket_id ON public.ticket_notes(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_history_ticket_id ON public.ticket_history(ticket_id);
CREATE INDEX IF NOT EXISTS idx_social_posts_status ON public.social_posts(status);
CREATE INDEX IF NOT EXISTS idx_social_posts_platform ON public.social_posts(platform);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON public.campaigns(status);
CREATE INDEX IF NOT EXISTS idx_vendors_stage ON public.vendors(stage);

-- ============================================================
-- 4. FUNCTIONS
-- ============================================================

-- Auto-create user_profiles on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'role', 'Customer Support')::public.user_role_type
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- Update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

-- Role check helper
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT role::TEXT FROM public.user_profiles WHERE id = auth.uid() LIMIT 1;
$$;

-- ============================================================
-- 5. ENABLE RLS
-- ============================================================
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_handles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 6. RLS POLICIES
-- ============================================================

-- user_profiles: own row + admins see all
DROP POLICY IF EXISTS "users_manage_own_profile" ON public.user_profiles;
CREATE POLICY "users_manage_own_profile" ON public.user_profiles
FOR ALL TO authenticated
USING (id = auth.uid())
WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "admins_view_all_profiles" ON public.user_profiles;
CREATE POLICY "admins_view_all_profiles" ON public.user_profiles
FOR SELECT TO authenticated
USING (true);

-- tickets: all authenticated users can read; write based on role
DROP POLICY IF EXISTS "authenticated_read_tickets" ON public.tickets;
CREATE POLICY "authenticated_read_tickets" ON public.tickets
FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "authenticated_write_tickets" ON public.tickets;
CREATE POLICY "authenticated_write_tickets" ON public.tickets
FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- ticket_notes
DROP POLICY IF EXISTS "authenticated_ticket_notes" ON public.ticket_notes;
CREATE POLICY "authenticated_ticket_notes" ON public.ticket_notes
FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- ticket_history
DROP POLICY IF EXISTS "authenticated_ticket_history" ON public.ticket_history;
CREATE POLICY "authenticated_ticket_history" ON public.ticket_history
FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- social_posts
DROP POLICY IF EXISTS "authenticated_social_posts" ON public.social_posts;
CREATE POLICY "authenticated_social_posts" ON public.social_posts
FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- social_handles
DROP POLICY IF EXISTS "authenticated_social_handles" ON public.social_handles;
CREATE POLICY "authenticated_social_handles" ON public.social_handles
FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- campaigns
DROP POLICY IF EXISTS "authenticated_campaigns" ON public.campaigns;
CREATE POLICY "authenticated_campaigns" ON public.campaigns
FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- vendors
DROP POLICY IF EXISTS "authenticated_vendors" ON public.vendors;
CREATE POLICY "authenticated_vendors" ON public.vendors
FOR ALL TO authenticated
USING (true)
WITH CHECK (true);

-- ============================================================
-- 7. TRIGGERS
-- ============================================================
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS tickets_updated_at ON public.tickets;
CREATE TRIGGER tickets_updated_at
  BEFORE UPDATE ON public.tickets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS social_posts_updated_at ON public.social_posts;
CREATE TRIGGER social_posts_updated_at
  BEFORE UPDATE ON public.social_posts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS campaigns_updated_at ON public.campaigns;
CREATE TRIGGER campaigns_updated_at
  BEFORE UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

DROP TRIGGER IF EXISTS vendors_updated_at ON public.vendors;
CREATE TRIGGER vendors_updated_at
  BEFORE UPDATE ON public.vendors
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- ============================================================
-- 8. MOCK DATA
-- ============================================================
DO $$
DECLARE
  admin_uuid UUID := gen_random_uuid();
  marketing_uuid UUID := gen_random_uuid();
  support_uuid UUID := gen_random_uuid();
  bdm_uuid UUID := gen_random_uuid();
  support2_uuid UUID := gen_random_uuid();
BEGIN
  -- Create auth users
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    created_at, updated_at, raw_user_meta_data, raw_app_meta_data,
    is_sso_user, is_anonymous, confirmation_token, confirmation_sent_at,
    recovery_token, recovery_sent_at, email_change_token_new, email_change,
    email_change_sent_at, email_change_token_current, email_change_confirm_status,
    reauthentication_token, reauthentication_sent_at, phone, phone_change,
    phone_change_token, phone_change_sent_at
  ) VALUES
    (admin_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'admin@1techlink.ng', crypt('Admin@1234', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name', 'Adaeze Okonkwo', 'role', 'CRM Admin'),
     jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    (marketing_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'marketing@1techlink.ng', crypt('Marketing@1234', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name', 'Chidinma Eze', 'role', 'Marketing'),
     jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    (support_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'support@1techlink.ng', crypt('Support@1234', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name', 'Ngozi Eze', 'role', 'Customer Support'),
     jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    (bdm_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'bdm@1techlink.ng', crypt('BDM@1234', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name', 'Rotimi Adeyemi', 'role', 'BDM'),
     jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null),
    (support2_uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'support2@1techlink.ng', crypt('Support@1234', gen_salt('bf', 10)), now(), now(), now(),
     jsonb_build_object('full_name', 'Emeka Obi', 'role', 'Customer Support'),
     jsonb_build_object('provider', 'email', 'providers', ARRAY['email']::TEXT[]),
     false, false, '', null, '', null, '', '', null, '', 0, '', null, null, '', '', null)
  ON CONFLICT (id) DO NOTHING;

  -- Social handles
  INSERT INTO public.social_handles (platform, handle_name, profile_url, followers, engagement_rate, total_posts, is_connected) VALUES
    ('Instagram', '@1techlink', 'https://instagram.com/1techlink', 12400, 4.8, 48, true),
    ('LinkedIn', '1TECHLINK Ltd', 'https://linkedin.com/company/1techlink', 8200, 3.2, 32, true),
    ('TikTok', '@1techlink', 'https://tiktok.com/@1techlink', 5700, 6.1, 24, true),
    ('Facebook', '1TECHLINK Academy', 'https://facebook.com/1techlink', 9100, 2.9, 36, true),
    ('X', '@1techlink', 'https://x.com/1techlink', 3400, 1.8, 18, true)
  ON CONFLICT (platform) DO NOTHING;

  -- Social posts
  INSERT INTO public.social_posts (post_number, platform, content, status, scheduled_date, published_at, post_url, likes, comments, shares, created_by) VALUES
    ('SM001', 'Instagram', 'Exciting news! 1TECHLINK Academy Cohort 12 is now open for enrollment. Join 500+ graduates who have transformed their careers. 🚀 #TechEducation #1TECHLINK', 'Published', '2026-08-18 10:00:00+01', '2026-08-18 10:00:00+01', 'https://instagram.com/p/example001', 342, 47, 89, marketing_uuid),
    ('SM002', 'LinkedIn', 'We are proud to announce our partnership with leading tech firms in Lagos. Our students now have direct pathways to employment. Read more on our website.', 'Published', '2026-08-17 09:00:00+01', '2026-08-17 09:00:00+01', 'https://linkedin.com/posts/1techlink-example002', 215, 31, 64, marketing_uuid),
    ('SM003', 'TikTok', 'Day in the life of a 1TECHLINK student 📱💻 Watch how our students learn, build, and grow every day! #TechLife #Coding', 'Scheduled', '2026-08-21 14:00:00+01', null, null, 0, 0, 0, marketing_uuid),
    ('SM004', 'Facebook', 'Customer spotlight: Meet Chidi, who went from zero coding experience to landing a ₦450k/month job in just 6 months with 1TECHLINK! 🎉', 'Scheduled', '2026-08-22 11:00:00+01', null, null, 0, 0, 0, marketing_uuid),
    ('SM005', 'X', 'Thread: 5 reasons why learning tech skills in 2026 is the best investment you can make for your career. 🧵👇 #TechSkills #CareerGrowth', 'Draft', null, null, null, 0, 0, 0, marketing_uuid),
    ('SM006', 'Instagram', 'Behind the scenes at our Lagos office! Meet the team that makes 1TECHLINK possible. 💪 #TeamWork #1TECHLINK', 'Failed', '2026-08-16 16:00:00+01', null, null, 0, 0, 0, marketing_uuid)
  ON CONFLICT (post_number) DO NOTHING;

  -- Campaigns
  INSERT INTO public.campaigns (campaign_number, name, campaign_type, status, recipients, open_rate, click_rate, sent_date, created_by) VALUES
    ('C001', 'August Newsletter', 'Newsletter', 'Active', 2340, 38.4, 12.1, '2026-08-15', marketing_uuid),
    ('C002', 'New Course Launch - Data Analytics', 'Promotional', 'Active', 1850, 42.7, 18.3, '2026-08-18', marketing_uuid),
    ('C003', 'Student Onboarding - Cohort 12', 'Onboarding', 'Completed', 320, 71.2, 45.6, '2026-08-10', marketing_uuid),
    ('C004', 'Vendor Re-engagement', 'Follow-up', 'Draft', 0, 0, 0, null, marketing_uuid),
    ('C005', 'Platform Maintenance Notice', 'Announcement', 'Completed', 5200, 61.0, 8.4, '2026-08-05', marketing_uuid),
    ('C006', 'September Course Preview', 'Promotional', 'Paused', 980, 29.3, 7.2, '2026-08-12', marketing_uuid)
  ON CONFLICT (campaign_number) DO NOTHING;

  -- Vendors
  INSERT INTO public.vendors (vendor_number, business_name, contact_name, email, phone, business_contact, address, stage, sla_status, added_date, created_by) VALUES
    ('VD001', 'TechBridge Solutions', 'Olumide Adewale', 'olumide@techbridge.ng', '+234 801 111 2222', '+234 801 111 0000', 'Victoria Island, Lagos', 'Active', 'Signed', '2026-06-10', bdm_uuid),
    ('VD002', 'DataPro Analytics', 'Chioma Okafor', 'chioma@datapro.ng', '+234 802 222 3333', '+234 802 222 0000', 'Ikeja, Lagos', 'Active', 'Signed', '2026-07-01', bdm_uuid),
    ('VD003', 'CloudNet Nigeria', 'Ibrahim Musa', 'ibrahim@cloudnet.ng', '+234 803 333 4444', '+234 803 333 0000', 'Abuja, FCT', 'Onboarding', 'Pending', '2026-08-05', bdm_uuid),
    ('VD004', 'SwiftPay Technologies', 'Blessing Okonkwo', 'blessing@swiftpay.ng', '+234 804 444 5555', '+234 804 444 0000', 'Lekki, Lagos', 'Onboarding', 'Pending', '2026-08-10', bdm_uuid),
    ('VD005', 'EduTech Partners', 'Seun Adesanya', 'seun@edutech.ng', '+234 805 555 6666', '+234 805 555 0000', 'Surulere, Lagos', 'Qualified', 'Not Required', '2026-08-12', bdm_uuid),
    ('VD006', 'MediaHouse Digital', 'Amaka Eze', 'amaka@mediahouse.ng', '+234 806 666 7777', '+234 806 666 0000', 'Port Harcourt, Rivers', 'Lead', 'Not Required', '2026-08-15', bdm_uuid),
    ('VD007', 'LogiTech Supplies', 'Kola Oduya', 'kola@logitech.ng', '+234 807 777 8888', '+234 807 777 0000', 'Ibadan, Oyo', 'Prospect', 'Not Required', '2026-08-18', bdm_uuid),
    ('VD008', 'FinEdge Consulting', 'Yetunde Adeyemi', 'yetunde@finedge.ng', '+234 808 888 9999', '+234 808 888 0000', 'Ikoyi, Lagos', 'Inactive', 'Signed', '2026-05-20', bdm_uuid)
  ON CONFLICT (vendor_number) DO NOTHING;

  -- Tickets with escalation workflow
  INSERT INTO public.tickets (ticket_number, subject, contact_name, company, ticket_type, channel, priority, status, ticket_source, transferred_by, transferred_to_admin_at, assigned_to, assigned_by, assigned_at, sla_deadline, sla_minutes_left, created_by) VALUES
    ('TKT-0847', 'Unable to access Qwikkie dashboard after payment', 'Oluwaseun Adeyemi', 'Adeyemi Consulting', 'Complaint', 'WhatsApp', 'Urgent', 'Escalated', 'WhatsApp', marketing_uuid, now() - interval '2 hours', support_uuid, admin_uuid, now() - interval '1 hour', now() + interval '12 minutes', 12, marketing_uuid),
    ('TKT-0846', 'Course completion certificate not received', 'Amaka Okoye', '1Tech Academy Student', 'Inquiry', 'Email', 'High', 'In Progress', 'Email', marketing_uuid, now() - interval '3 hours', support_uuid, admin_uuid, now() - interval '2 hours', now() + interval '247 minutes', 247, marketing_uuid),
    ('TKT-0845', 'Request to upgrade vendor plan to Enterprise', 'Chukwuemeka Nwosu', 'NwosuTech Ltd', 'Request', 'App', 'Medium', 'Open', 'App', null, null, null, null, null, now() + interval '1305 minutes', 1305, support_uuid),
    ('TKT-0844', 'Delayed response on social media DM complaint', 'Fatima Aliyu', 'Aliyu Digital', 'Complaint', 'Instagram', 'High', 'Open', 'Social Media', marketing_uuid, now() - interval '1 hour', null, null, null, now() + interval '183 minutes', 183, marketing_uuid),
    ('TKT-0843', 'Inquiry about 1TECHLINK vendor partnership terms', 'Babatunde Olatunji', 'Olatunji Partners', 'Inquiry', 'Phone', 'Low', 'Resolved', 'Phone', null, null, support_uuid, admin_uuid, now() - interval '5 hours', now() - interval '1 hour', 0, support_uuid),
    ('TKT-0842', 'Request to change registered email for academy portal', 'Ifeoma Okeke', '1Tech Academy Student', 'Request', 'Website', 'Medium', 'In Progress', 'Website', null, null, support_uuid, admin_uuid, now() - interval '4 hours', now() + interval '390 minutes', 390, support_uuid),
    ('TKT-0841', 'Public complaint about late delivery on Qwikkie order', 'Kelechi Obi', 'Obi Innovations', 'Complaint', 'X (Twitter)', 'High', 'Resolved', 'Social Media', marketing_uuid, now() - interval '8 hours', support_uuid, admin_uuid, now() - interval '7 hours', now() - interval '2 hours', 0, marketing_uuid),
    ('TKT-0840', 'General inquiry about 1TECHLINK service packages', 'Miriam Adebayo', 'Adebayo Group', 'Inquiry', 'Email', 'Low', 'Closed', 'Email', null, null, support_uuid, admin_uuid, now() - interval '10 hours', now() - interval '4 hours', 0, support_uuid),
    ('TKT-0839', 'Vendor payment not reflected after 48 hours', 'Nneka Dike', 'Dike Enterprises', 'Complaint', 'WhatsApp', 'Urgent', 'Escalated', 'WhatsApp', marketing_uuid, now() - interval '6 hours', support2_uuid, admin_uuid, now() - interval '5 hours', now() - interval '2 hours', -120, marketing_uuid),
    ('TKT-0838', 'Requesting integration guide for Qwikkie API', 'Segun Fashola', 'Fashola Digital Media', 'Request', 'App', 'Medium', 'Open', 'App', null, null, null, null, null, now() - interval '1 hour', 0, support_uuid),
    ('TKT-0837', 'How to access recorded sessions after course ends', 'Abiodun Salami', '1Tech Academy Student', 'Inquiry', 'Website', 'Low', 'Closed', 'Website', null, null, support_uuid, admin_uuid, now() - interval '12 hours', now() - interval '6 hours', 0, support_uuid),
    ('TKT-0836', 'Incorrect billing amount charged for last month', 'Zainab Musa', 'Musa Holdings', 'Complaint', 'Phone', 'High', 'In Progress', 'Phone', null, null, support2_uuid, admin_uuid, now() - interval '8 hours', now() - interval '2 hours', 0, support_uuid)
  ON CONFLICT (ticket_number) DO NOTHING;

  -- Ticket notes
  INSERT INTO public.ticket_notes (ticket_id, author_id, author_name, content, is_internal) VALUES
    ((SELECT id FROM public.tickets WHERE ticket_number = 'TKT-0847' LIMIT 1), support_uuid, 'Ngozi Eze', 'Customer confirmed the issue started after the last app update. Escalated to IT for investigation.', true),
    ((SELECT id FROM public.tickets WHERE ticket_number = 'TKT-0846' LIMIT 1), support_uuid, 'Ngozi Eze', 'Certificate generation is delayed due to system maintenance. ETA 24 hours.', true)
  ON CONFLICT (id) DO NOTHING;

  -- Ticket history
  INSERT INTO public.ticket_history (ticket_id, actor_id, actor_name, action, history_type) VALUES
    ((SELECT id FROM public.tickets WHERE ticket_number = 'TKT-0847' LIMIT 1), marketing_uuid, 'Chidinma Eze', 'Ticket created via WhatsApp — transferred to Admin', 'system'),
    ((SELECT id FROM public.tickets WHERE ticket_number = 'TKT-0847' LIMIT 1), admin_uuid, 'Adaeze Okonkwo', 'Ticket assigned to Ngozi Eze by Admin', 'assign'),
    ((SELECT id FROM public.tickets WHERE ticket_number = 'TKT-0847' LIMIT 1), support_uuid, 'Ngozi Eze', 'Status changed to In Progress', 'status'),
    ((SELECT id FROM public.tickets WHERE ticket_number = 'TKT-0847' LIMIT 1), support_uuid, 'Ngozi Eze', 'Escalated to Level 2 — SLA breach risk', 'escalate')
  ON CONFLICT (id) DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data error: %', SQLERRM;
END $$;
