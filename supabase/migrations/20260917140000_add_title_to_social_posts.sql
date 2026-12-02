-- Add title column to social_posts table
ALTER TABLE public.social_posts
ADD COLUMN IF NOT EXISTS title TEXT DEFAULT '';
