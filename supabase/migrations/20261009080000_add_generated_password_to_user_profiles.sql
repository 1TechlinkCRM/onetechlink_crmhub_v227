-- Add generated_password column to user_profiles
-- Stores the plain-text temporary password set at account creation for admin reference

ALTER TABLE public.user_profiles
ADD COLUMN IF NOT EXISTS generated_password TEXT DEFAULT NULL;
