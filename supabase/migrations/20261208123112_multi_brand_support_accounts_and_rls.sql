/*
# Multi-brand customer support structure — part 2: accounts + brand-aware RLS

1. Purpose
The single "Customer Support" role is being split into two brand-specific roles so that
1Tech Academy and Qwikkie each have their own support team, supervised by one central
Head of Customer Support.

2. Data changes
- support@1techlink.ng  -> role "Customer Support 1Tech Academy", brand "1Tech Academy"
- support2@1techlink.ng -> role "Customer Support Qwikkie",        brand "Qwikkie"
- bolade@gmail.com      -> role "Customer Support 1Tech Academy", brand "1Tech Academy"
- asdfghjkk@gmail.com   -> role "Customer Support Qwikkie",        brand "Qwikkie"
All four rows already exist; only the role/brand columns are updated.

3. Security (row level security)
The previous policies on tickets, ticket_notes, ticket_history, ticket_attachments,
contacts, vendors and chat_sessions allowed ANY authenticated user to read and write
ANY row. They are replaced with brand-aware policies:

- Brand-specific agents ("Customer Support 1Tech Academy" / "Customer Support Qwikkie")
  can only SELECT / INSERT / UPDATE / DELETE rows whose `brand` matches the brand
  stored on their own `user_profiles` row.
- Privileged roles (Head of Customer Support, CRM Admin, System Admin, Management)
  see all brands.
- Child tables (ticket_notes, ticket_history, ticket_attachments) inherit the brand
  of their parent ticket.
- WITH CHECK clauses prevent any agent from writing rows branded for the other team.
- Helper functions `public.user_allowed_brands()` and `public.is_brand_privileged()`
  centralise the logic and are locked down to `authenticated` only.

4. Grants
CRUD grants on all affected tables remain with `authenticated` (RLS decides which
rows), plus `service_role` for server-side API routes that bypass RLS.

5. Notes
- Policies are dropped and recreated (idempotent) rather than altered.
- No tables, columns or data are dropped. Real records are preserved.
*/

-- ─── 1. Demo / legacy agent account reassignment ─────────────────────────────
UPDATE public.user_profiles SET role = 'Customer Support 1Tech Academy', brand = '1Tech Academy'
  WHERE email IN ('support@1techlink.ng', 'bolade@gmail.com');

UPDATE public.user_profiles SET role = 'Customer Support Qwikkie', brand = 'Qwikkie'
  WHERE email IN ('support2@1techlink.ng', 'asdfghjkk@gmail.com');

-- ─── 2. Helper: brands the current user may access ───────────────────────────
CREATE OR REPLACE FUNCTION public.user_allowed_brands() RETURNS TABLE (brand text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN up.role = 'Customer Support 1Tech Academy' THEN ARRAY['1Tech Academy'::text]
    WHEN up.role = 'Customer Support Qwikkie'       THEN ARRAY['Qwikkie'::text]
    ELSE ARRAY['1Tech Academy'::text, 'Qwikkie'::text]
  END
  FROM public.user_profiles up
  WHERE up.id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_brand_privileged() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.role IN ('Head of Customer Support', 'CRM Admin', 'System Admin', 'Management')
  );
$$;

REVOKE EXECUTE ON FUNCTION public.user_allowed_brands() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_brand_privileged() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_allowed_brands() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_brand_privileged() TO authenticated;

-- ─── 3. Brand-aware RLS ──────────────────────────────────────────────────────
-- TICKETS
DROP POLICY IF EXISTS "authenticated_read_tickets" ON public.tickets;
DROP POLICY IF EXISTS "authenticated_write_tickets" ON public.tickets;
DROP POLICY IF EXISTS "tickets_full_access" ON public.tickets;

CREATE POLICY "tickets_brand_select" ON public.tickets FOR SELECT TO authenticated
  USING ( brand = ANY (SELECT brand FROM public.user_allowed_brands()) );
CREATE POLICY "tickets_brand_insert" ON public.tickets FOR INSERT TO authenticated
  WITH CHECK ( brand = ANY (SELECT brand FROM public.user_allowed_brands()) );
CREATE POLICY "tickets_brand_update" ON public.tickets FOR UPDATE TO authenticated
  USING ( brand = ANY (SELECT brand FROM public.user_allowed_brands()) )
  WITH CHECK ( brand = ANY (SELECT brand FROM public.user_allowed_brands()) );
CREATE POLICY "tickets_brand_delete" ON public.tickets FOR DELETE TO authenticated
  USING ( brand = ANY (SELECT brand FROM public.user_allowed_brands()) );

-- TICKET NOTES
DROP POLICY IF EXISTS "ticket_notes_full_access" ON public.ticket_notes;
DROP POLICY IF EXISTS "authenticated_ticket_notes" ON public.ticket_notes;

CREATE POLICY "ticket_notes_brand_select" ON public.ticket_notes FOR SELECT TO authenticated
  USING ( EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_notes.ticket_id
            AND t.brand = ANY (SELECT brand FROM public.user_allowed_brands())) );
CREATE POLICY "ticket_notes_brand_insert" ON public.ticket_notes FOR INSERT TO authenticated
  WITH CHECK ( EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_notes.ticket_id
            AND t.brand = ANY (SELECT brand FROM public.user_allowed_brands())) );
CREATE POLICY "ticket_notes_brand_update" ON public.ticket_notes FOR UPDATE TO authenticated
  USING ( EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_notes.ticket_id
            AND t.brand = ANY (SELECT brand FROM public.user_allowed_brands())) );
CREATE POLICY "ticket_notes_brand_delete" ON public.ticket_notes FOR DELETE TO authenticated
  USING ( EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_notes.ticket_id
            AND t.brand = ANY (SELECT brand FROM public.user_allowed_brands())) );

-- TICKET HISTORY
DROP POLICY IF EXISTS "ticket_history_full_access" ON public.ticket_history;
DROP POLICY IF EXISTS "authenticated_ticket_history" ON public.ticket_history;

CREATE POLICY "ticket_history_brand_select" ON public.ticket_history FOR SELECT TO authenticated
  USING ( EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_history.ticket_id
            AND t.brand = ANY (SELECT brand FROM public.user_allowed_brands())) );
CREATE POLICY "ticket_history_brand_insert" ON public.ticket_history FOR INSERT TO authenticated
  WITH CHECK ( EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_history.ticket_id
            AND t.brand = ANY (SELECT brand FROM public.user_allowed_brands())) );
CREATE POLICY "ticket_history_brand_update" ON public.ticket_history FOR UPDATE TO authenticated
  USING ( EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_history.ticket_id
            AND t.brand = ANY (SELECT brand FROM public.user_allowed_brands())) );
CREATE POLICY "ticket_history_brand_delete" ON public.ticket_history FOR DELETE TO authenticated
  USING ( EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_history.ticket_id
            AND t.brand = ANY (SELECT brand FROM public.user_allowed_brands())) );

-- TICKET ATTACHMENTS
DROP POLICY IF EXISTS "ticket_attachments_full_access" ON public.ticket_attachments;
DROP POLICY IF EXISTS "authenticated_ticket_attachments" ON public.ticket_attachments;

CREATE POLICY "ticket_attachments_brand_select" ON public.ticket_attachments FOR SELECT TO authenticated
  USING ( EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_attachments.ticket_id
            AND t.brand = ANY (SELECT brand FROM public.user_allowed_brands())) );
CREATE POLICY "ticket_attachments_brand_insert" ON public.ticket_attachments FOR INSERT TO authenticated
  WITH CHECK ( EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_attachments.ticket_id
            AND t.brand = ANY (SELECT brand FROM public.user_allowed_brands())) );
CREATE POLICY "ticket_attachments_brand_update" ON public.ticket_attachments FOR UPDATE TO authenticated
  USING ( EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_attachments.ticket_id
            AND t.brand = ANY (SELECT brand FROM public.user_allowed_brands())) );
CREATE POLICY "ticket_attachments_brand_delete" ON public.ticket_attachments FOR DELETE TO authenticated
  USING ( EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_attachments.ticket_id
            AND t.brand = ANY (SELECT brand FROM public.user_allowed_brands())) );

-- CONTACTS
DROP POLICY IF EXISTS "contacts_read_all" ON public.contacts;
DROP POLICY IF EXISTS "contacts_insert" ON public.contacts;
DROP POLICY IF EXISTS "contacts_update" ON public.contacts;
DROP POLICY IF EXISTS "contacts_delete" ON public.contacts;

CREATE POLICY "contacts_brand_select" ON public.contacts FOR SELECT TO authenticated
  USING ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) );
CREATE POLICY "contacts_brand_insert" ON public.contacts FOR INSERT TO authenticated
  WITH CHECK ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) );
CREATE POLICY "contacts_brand_update" ON public.contacts FOR UPDATE TO authenticated
  USING ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) )
  WITH CHECK ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) );
CREATE POLICY "contacts_brand_delete" ON public.contacts FOR DELETE TO authenticated
  USING ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) );

-- VENDORS
DROP POLICY IF EXISTS "authenticated_vendors" ON public.vendors;

CREATE POLICY "vendors_brand_select" ON public.vendors FOR SELECT TO authenticated
  USING ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) );
CREATE POLICY "vendors_brand_insert" ON public.vendors FOR INSERT TO authenticated
  WITH CHECK ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) );
CREATE POLICY "vendors_brand_update" ON public.vendors FOR UPDATE TO authenticated
  USING ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) )
  WITH CHECK ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) );
CREATE POLICY "vendors_brand_delete" ON public.vendors FOR DELETE TO authenticated
  USING ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) );

-- CHAT SESSIONS
DROP POLICY IF EXISTS "chat_sessions_full_access" ON public.chat_sessions;
DROP POLICY IF EXISTS "authenticated_chat_sessions" ON public.chat_sessions;

CREATE POLICY "chat_sessions_brand_select" ON public.chat_sessions FOR SELECT TO authenticated
  USING ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) );
CREATE POLICY "chat_sessions_brand_insert" ON public.chat_sessions FOR INSERT TO authenticated
  WITH CHECK ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) );
CREATE POLICY "chat_sessions_brand_update" ON public.chat_sessions FOR UPDATE TO authenticated
  USING ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) )
  WITH CHECK ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) );
CREATE POLICY "chat_sessions_brand_delete" ON public.chat_sessions FOR DELETE TO authenticated
  USING ( is_brand_privileged() OR brand = ANY (SELECT brand FROM public.user_allowed_brands()) );

-- GRANTS (same verbs as before; kept explicit so the Data API keeps working)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tickets TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ticket_notes TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ticket_history TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ticket_attachments TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contacts TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendors TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_sessions TO authenticated, service_role;
