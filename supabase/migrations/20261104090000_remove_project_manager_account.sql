-- Remove the Project Manager demo account and any Project Manager profiles.
DO $$
DECLARE
  pm_id UUID;
BEGIN
  FOR pm_id IN
    SELECT id FROM public.user_profiles WHERE role::text = 'Project Manager'
    UNION
    SELECT id FROM auth.users WHERE email = 'project.manager@1techlink.ng'
  LOOP
    BEGIN
      UPDATE public.tickets SET assigned_to = NULL WHERE assigned_to = pm_id;
      UPDATE public.tickets SET assigned_by = NULL WHERE assigned_by = pm_id;
      UPDATE public.tickets SET transferred_by = NULL WHERE transferred_by = pm_id;
      UPDATE public.tickets SET created_by = NULL WHERE created_by = pm_id;
      UPDATE public.ticket_notes SET author_id = NULL WHERE author_id = pm_id;
      UPDATE public.ticket_history SET actor_id = NULL WHERE actor_id = pm_id;
      UPDATE public.ticket_attachments SET uploader_id = NULL WHERE uploader_id = pm_id;
      UPDATE public.social_posts SET created_by = NULL WHERE created_by = pm_id;
      UPDATE public.campaigns SET created_by = NULL WHERE created_by = pm_id;
      UPDATE public.vendors SET created_by = NULL WHERE created_by = pm_id;
      UPDATE public.surveys SET created_by = NULL WHERE created_by = pm_id;
      UPDATE public.contacts SET created_by = NULL WHERE created_by = pm_id;
      UPDATE public.projects SET created_by = NULL WHERE created_by = pm_id;
      UPDATE public.chat_sessions SET created_by = NULL WHERE created_by = pm_id;
      UPDATE public.account_activity_log SET actor_id = NULL WHERE actor_id = pm_id;
      UPDATE public.account_activity_log SET target_user_id = NULL WHERE target_user_id = pm_id;
      DELETE FROM public.user_profiles WHERE id = pm_id;
      DELETE FROM auth.users WHERE id = pm_id;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Project Manager cleanup skipped for %: %', pm_id, SQLERRM;
    END;
  END LOOP;
END $$;

COMMENT ON TABLE public.user_profiles IS
  'CRM user profiles. Demo accounts: admin@1techlink.ng (CRM Admin), bdm@1techlink.ng (BDM), bdm.support@1techlink.ng (BDM_Support), support@1techlink.ng (Customer Support), marketing@1techlink.ng (Digital Marketing), head.marketing@1techlink.ng (Head of Digital Media)';
