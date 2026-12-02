-- Migration: Add brand column to all relevant tables
-- Timestamp: 20260907120000 (higher than all existing migrations)

-- Add brand column to tickets table
ALTER TABLE public.tickets
ADD COLUMN IF NOT EXISTS brand TEXT NOT NULL DEFAULT '1Tech Academy';

-- Add brand column to contacts table
ALTER TABLE public.contacts
ADD COLUMN IF NOT EXISTS brand TEXT NOT NULL DEFAULT '1Tech Academy';

-- Add brand column to campaigns table
ALTER TABLE public.campaigns
ADD COLUMN IF NOT EXISTS brand TEXT NOT NULL DEFAULT '1Tech Academy';

-- Add brand column to vendors table
ALTER TABLE public.vendors
ADD COLUMN IF NOT EXISTS brand TEXT NOT NULL DEFAULT '1Tech Academy';

-- Add brand column to surveys table
ALTER TABLE public.surveys
ADD COLUMN IF NOT EXISTS brand TEXT NOT NULL DEFAULT '1Tech Academy';

-- Add brand column to projects table
ALTER TABLE public.projects
ADD COLUMN IF NOT EXISTS brand TEXT NOT NULL DEFAULT '1Tech Academy';

-- Add brand column to social_posts table
ALTER TABLE public.social_posts
ADD COLUMN IF NOT EXISTS brand TEXT NOT NULL DEFAULT '1Tech Academy';

-- Randomize brand for existing records in all tables
-- tickets
UPDATE public.tickets
SET brand = CASE WHEN (EXTRACT(EPOCH FROM created_at)::BIGINT % 2 = 0) THEN '1Tech Academy' ELSE 'Qwikkie' END
WHERE brand = '1Tech Academy';

-- contacts
UPDATE public.contacts
SET brand = CASE WHEN (EXTRACT(EPOCH FROM created_at)::BIGINT % 2 = 0) THEN '1Tech Academy' ELSE 'Qwikkie' END
WHERE brand = '1Tech Academy';

-- campaigns
UPDATE public.campaigns
SET brand = CASE WHEN (EXTRACT(EPOCH FROM created_at)::BIGINT % 2 = 0) THEN '1Tech Academy' ELSE 'Qwikkie' END
WHERE brand = '1Tech Academy';

-- vendors
UPDATE public.vendors
SET brand = CASE WHEN (EXTRACT(EPOCH FROM created_at)::BIGINT % 2 = 0) THEN '1Tech Academy' ELSE 'Qwikkie' END
WHERE brand = '1Tech Academy';

-- surveys
UPDATE public.surveys
SET brand = CASE WHEN (EXTRACT(EPOCH FROM created_at)::BIGINT % 2 = 0) THEN '1Tech Academy' ELSE 'Qwikkie' END
WHERE brand = '1Tech Academy';

-- projects
UPDATE public.projects
SET brand = CASE WHEN (EXTRACT(EPOCH FROM created_at)::BIGINT % 2 = 0) THEN '1Tech Academy' ELSE 'Qwikkie' END
WHERE brand = '1Tech Academy';

-- social_posts: update to use brand column instead of content tag
UPDATE public.social_posts
SET brand = CASE 
  WHEN content LIKE '%[Brand: Qwikkie]%' THEN 'Qwikkie'
  WHEN content LIKE '%[Brand: 1Tech Academy]%' THEN '1Tech Academy'
  WHEN (EXTRACT(EPOCH FROM created_at)::BIGINT % 2 = 0) THEN '1Tech Academy'
  ELSE 'Qwikkie'
END;

-- Clean up brand tags from social_posts content (now stored in brand column)
UPDATE public.social_posts
SET content = TRIM(REGEXP_REPLACE(content, '\s*\[Brand: (1Tech Academy|Qwikkie)\]', '', 'g'))
WHERE content LIKE '%[Brand:%';

-- Add indexes for brand column on frequently queried tables
CREATE INDEX IF NOT EXISTS idx_tickets_brand ON public.tickets(brand);
CREATE INDEX IF NOT EXISTS idx_contacts_brand ON public.contacts(brand);
CREATE INDEX IF NOT EXISTS idx_campaigns_brand ON public.campaigns(brand);
CREATE INDEX IF NOT EXISTS idx_vendors_brand ON public.vendors(brand);
CREATE INDEX IF NOT EXISTS idx_surveys_brand ON public.surveys(brand);
CREATE INDEX IF NOT EXISTS idx_projects_brand ON public.projects(brand);
CREATE INDEX IF NOT EXISTS idx_social_posts_brand ON public.social_posts(brand);
