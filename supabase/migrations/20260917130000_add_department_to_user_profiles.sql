-- Add department column to user_profiles
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS department text DEFAULT NULL;

-- Update existing demo users with sensible defaults
UPDATE public.user_profiles SET department = 'Digital Marketing' WHERE role = 'Head of Digital Marketing';
UPDATE public.user_profiles SET department = 'Digital Marketing' WHERE role = 'Marketing';
UPDATE public.user_profiles SET department = 'BDM' WHERE role = 'BDM';
UPDATE public.user_profiles SET department = 'Support' WHERE role = 'Customer Support';
UPDATE public.user_profiles SET department = 'Management' WHERE role = 'Management';
UPDATE public.user_profiles SET department = 'Projects' WHERE role = 'Project Manager';
