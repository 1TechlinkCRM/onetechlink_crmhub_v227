-- CRM data reset: clears demo/test/sample records only.
-- Preserves: auth.users, public.user_profiles (logins, roles, departments, brand access, status),
-- public.user_presence, and all schema objects (tables, policies, functions, triggers).
DO $$
DECLARE
    tbl TEXT;
    tables_to_clear TEXT[] := ARRAY[
        'ticket_attachments',
        'ticket_notes',
        'ticket_history',
        'tickets',
        'social_post_metrics',
        'social_post_approvals',
        'social_engagement_items',
        'social_follower_snapshots',
        'social_posts',
        'social_handles',
        'social_connections',
        'campaigns',
        'vendors',
        'surveys',
        'contacts',
        'projects',
        'chat_sessions',
        'account_activity_log',
        'agent_activity_log'
    ]::TEXT[];
BEGIN
    FOREACH tbl IN ARRAY tables_to_clear LOOP
        IF EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = tbl
        ) THEN
            BEGIN
                EXECUTE format('DELETE FROM public.%I', tbl);
            EXCEPTION
                WHEN OTHERS THEN
                    RAISE NOTICE 'Could not clear public.%: %', tbl, SQLERRM;
            END;
        END IF;
    END LOOP;
END $$;
