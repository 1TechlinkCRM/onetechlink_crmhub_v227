-- Empties the two activity log tables only (Activity Log / Agent Performance reset).
-- Does NOT touch auth.users, public.user_profiles, user_presence, or any other table.
-- Plain DELETEs (no swallowed errors) so the reset is verifiable.
DELETE FROM public.agent_activity_log;
DELETE FROM public.account_activity_log;
