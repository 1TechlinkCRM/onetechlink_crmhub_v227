-- Migration: Add contact tracking columns for BDM Support audit trail
-- Tracks who added a contact (role) and who converted/contacted them

-- Add added_by_role column to track the role of the user who added the contact
ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS added_by_role TEXT,
  ADD COLUMN IF NOT EXISTS converted_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS converted_by_name TEXT,
  ADD COLUMN IF NOT EXISTS converted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS contacted_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS contacted_by_name TEXT,
  ADD COLUMN IF NOT EXISTS contacted_at TIMESTAMPTZ;

-- Add comment for documentation
COMMENT ON COLUMN public.contacts.added_by_role IS 'Role of the user who added this contact (e.g. BDM_Support, BDM)';
COMMENT ON COLUMN public.contacts.converted_by IS 'User ID of the person who converted this contact to vendor';
COMMENT ON COLUMN public.contacts.converted_by_name IS 'Full name of the person who converted this contact to vendor';
COMMENT ON COLUMN public.contacts.converted_at IS 'Timestamp when the contact was converted to vendor';
COMMENT ON COLUMN public.contacts.contacted_by IS 'User ID of the BDM who contacted this contact for vendor conversion';
COMMENT ON COLUMN public.contacts.contacted_by_name IS 'Full name of the BDM who contacted this contact';
COMMENT ON COLUMN public.contacts.contacted_at IS 'Timestamp when the BDM first contacted this contact';
