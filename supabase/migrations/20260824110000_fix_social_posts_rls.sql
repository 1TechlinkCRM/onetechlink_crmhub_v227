-- Fix social_posts RLS policy to ensure authenticated users can insert/update
-- This migration explicitly resets the RLS policies for social_posts

-- Drop existing policies
DROP POLICY IF EXISTS "authenticated_social_posts" ON public.social_posts;
DROP POLICY IF EXISTS "social_posts_select" ON public.social_posts;
DROP POLICY IF EXISTS "social_posts_insert" ON public.social_posts;
DROP POLICY IF EXISTS "social_posts_update" ON public.social_posts;
DROP POLICY IF EXISTS "social_posts_delete" ON public.social_posts;

-- Ensure RLS is enabled
ALTER TABLE public.social_posts ENABLE ROW LEVEL SECURITY;

-- SELECT: all authenticated users can read posts
CREATE POLICY "social_posts_select"
ON public.social_posts
FOR SELECT
TO authenticated
USING (true);

-- INSERT: authenticated users can create posts (created_by must match their uid OR be null)
CREATE POLICY "social_posts_insert"
ON public.social_posts
FOR INSERT
TO authenticated
WITH CHECK (
  created_by = auth.uid() OR created_by IS NULL
);

-- UPDATE: authenticated users can update any post (CRM shared access)
CREATE POLICY "social_posts_update"
ON public.social_posts
FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

-- DELETE: authenticated users can delete any post
CREATE POLICY "social_posts_delete"
ON public.social_posts
FOR DELETE
TO authenticated
USING (true);
