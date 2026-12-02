-- Fix campaigns RLS: ensure all authenticated users can insert/update/delete campaigns
-- This is a shared CRM where all team members collaborate on campaigns
-- The upsert operation triggers INSERT WITH CHECK even on updates, so we make it fully permissive

-- Drop all existing campaigns policies
DROP POLICY IF EXISTS "authenticated_campaigns" ON public.campaigns;
DROP POLICY IF EXISTS "campaigns_select" ON public.campaigns;
DROP POLICY IF EXISTS "campaigns_insert" ON public.campaigns;
DROP POLICY IF EXISTS "campaigns_update" ON public.campaigns;
DROP POLICY IF EXISTS "campaigns_delete" ON public.campaigns;
DROP POLICY IF EXISTS "campaigns_authenticated_all" ON public.campaigns;

-- Ensure RLS is enabled
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;

-- Single permissive policy: all authenticated users can do everything
CREATE POLICY "campaigns_authenticated_all"
ON public.campaigns
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);
