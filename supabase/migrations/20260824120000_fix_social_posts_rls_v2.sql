-- Fix social_posts RLS: allow all authenticated users to insert/update posts
-- The upsert operation triggers INSERT WITH CHECK even on updates, so we make it fully permissive

-- Drop all existing social_posts policies
DROP POLICY IF EXISTS "authenticated_social_posts" ON public.social_posts;
DROP POLICY IF EXISTS "social_posts_select" ON public.social_posts;
DROP POLICY IF EXISTS "social_posts_insert" ON public.social_posts;
DROP POLICY IF EXISTS "social_posts_update" ON public.social_posts;
DROP POLICY IF EXISTS "social_posts_delete" ON public.social_posts;

-- Ensure RLS is enabled
ALTER TABLE public.social_posts ENABLE ROW LEVEL SECURITY;

-- Single permissive policy: all authenticated users can do everything
-- This is a shared CRM where all team members collaborate on social posts
CREATE POLICY "social_posts_authenticated_all"
ON public.social_posts
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);
