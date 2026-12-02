-- Social Media: Content Calendar, Approval workflow, Publishing & Scheduling

-- 1. Extend enums (additive, idempotent)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'post_status_type' AND e.enumlabel = 'In Review') THEN
    ALTER TYPE public.post_status_type ADD VALUE 'In Review';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'post_status_type' AND e.enumlabel = 'Changes Requested') THEN
    ALTER TYPE public.post_status_type ADD VALUE 'Changes Requested';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'post_status_type' AND e.enumlabel = 'Approved') THEN
    ALTER TYPE public.post_status_type ADD VALUE 'Approved';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'post_platform_type' AND e.enumlabel = 'YouTube') THEN
    ALTER TYPE public.post_platform_type ADD VALUE 'YouTube';
  END IF;
END $$;

-- 2. New columns on social_posts
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS platforms TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS hashtags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS link_url TEXT;
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS image_urls TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS video_url TEXT;
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS campaign TEXT;
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL;
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS owner_name TEXT;
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS deadline TIMESTAMPTZ;
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS platform_results JSONB NOT NULL DEFAULT '{}'::JSONB;
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS last_error TEXT;
ALTER TABLE public.social_posts ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_social_posts_scheduled_date ON public.social_posts(scheduled_date);
CREATE INDEX IF NOT EXISTS idx_social_posts_campaign ON public.social_posts(campaign);

-- 3. Approval decisions record
CREATE TABLE IF NOT EXISTS public.social_post_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.social_posts(id) ON DELETE CASCADE,
  decision TEXT NOT NULL,
  comment TEXT,
  reviewer_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewer_name TEXT NOT NULL DEFAULT '',
  reviewer_role TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_social_post_approvals_post_id ON public.social_post_approvals(post_id);

ALTER TABLE public.social_post_approvals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "social_post_approvals_authenticated_all" ON public.social_post_approvals;
CREATE POLICY "social_post_approvals_authenticated_all"
ON public.social_post_approvals
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- 4. Network connections (per-platform API credentials, server-side use only)
CREATE TABLE IF NOT EXISTS public.social_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '1Tech Academy',
  account_label TEXT NOT NULL DEFAULT '',
  account_id TEXT,
  access_token TEXT,
  refresh_token TEXT,
  extra JSONB NOT NULL DEFAULT '{}'::JSONB,
  expires_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_social_connections_platform_brand ON public.social_connections(platform, brand);

ALTER TABLE public.social_connections ENABLE ROW LEVEL SECURITY;

-- Tokens are only readable by the service role (server routes). Authenticated users get no direct access.
DROP POLICY IF EXISTS "social_connections_no_client_access" ON public.social_connections;
CREATE POLICY "social_connections_no_client_access"
ON public.social_connections
FOR ALL
TO authenticated
USING (false)
WITH CHECK (false);

-- Safe view for the UI: connection status without secrets
CREATE OR REPLACE FUNCTION public.get_social_connection_status()
RETURNS TABLE(platform TEXT, brand TEXT, account_label TEXT, is_connected BOOLEAN, expires_at TIMESTAMPTZ)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $func$
  SELECT c.platform, c.brand, c.account_label, (c.access_token IS NOT NULL AND c.access_token <> '') AS is_connected, c.expires_at
  FROM public.social_connections c
$func$;

GRANT EXECUTE ON FUNCTION public.get_social_connection_status() TO authenticated;

-- 5. Storage bucket for post media (public so networks can pull media by URL)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'social-media-assets',
  'social-media-assets',
  true,
  524288000,
  ARRAY['image/jpeg','image/png','image/gif','image/webp','video/mp4','video/quicktime','video/webm']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "social_media_assets_public_read" ON storage.objects;
CREATE POLICY "social_media_assets_public_read"
ON storage.objects
FOR SELECT
TO public
USING (bucket_id = 'social-media-assets');

DROP POLICY IF EXISTS "social_media_assets_authenticated_insert" ON storage.objects;
CREATE POLICY "social_media_assets_authenticated_insert"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'social-media-assets');

DROP POLICY IF EXISTS "social_media_assets_authenticated_delete" ON storage.objects;
CREATE POLICY "social_media_assets_authenticated_delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (bucket_id = 'social-media-assets');
