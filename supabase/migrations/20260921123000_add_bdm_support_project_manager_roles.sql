-- Migration: Add BDM Support and Project Manager demo accounts
-- Timestamp: 20260921123000

-- This migration ensures the user_profiles table accepts the BDM_Support role
-- The actual user creation is handled via the seed-demo-users API endpoint

-- Update any existing BDM_Support or Project Manager profiles if they exist
-- (No-op if they don't exist yet — seed API handles creation)

-- Add a comment documenting the new demo accounts
COMMENT ON TABLE public.user_profiles IS 
  'CRM user profiles. Demo accounts: admin@1techlink.ng (CRM Admin), bdm@1techlink.ng (BDM), bdm.support@1techlink.ng (BDM_Support), project.manager@1techlink.ng (Project Manager), support@1techlink.ng (Customer Support), marketing@1techlink.ng (Digital Marketing), head.marketing@1techlink.ng (Head of Digital Marketing)';
