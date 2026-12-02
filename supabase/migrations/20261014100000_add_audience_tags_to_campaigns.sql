-- Add audience_tags column to campaigns
ALTER TABLE public.campaigns
ADD COLUMN IF NOT EXISTS audience_tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Allow new campaign kinds used by the campaign designer
ALTER TYPE public.campaign_type_enum ADD VALUE IF NOT EXISTS 'Email';
ALTER TYPE public.campaign_type_enum ADD VALUE IF NOT EXISTS 'Landing Page';
