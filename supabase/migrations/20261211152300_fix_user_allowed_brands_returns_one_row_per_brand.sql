/*
# Fix user_allowed_brands() return shape

1. Problem
- `user_allowed_brands()` is declared as `RETURNS TABLE(brand text)` (one row per brand),
  but its body returns the whole brand ARRAY as a single value. Every brand-scoped RLS
  policy compares a row's `brand` against `user_allowed_brands().brand` — instead of the
  individual brands, the "rows" were one garbled text blob (`{"1Tech Academy",Qwikkie}`),
  so no row ever matched. Result: every table scoped with these policies (tickets,
  contacts, vendors, chat_sessions, ticket_history, ticket_notes, ticket_attachments)
  became unreadable AND rejected all inserts with
  "new row violates row-level security policy" — including ticket creation.

2. Fix
- Rewrite the function body to return one row per allowed brand using UNNEST, so
  `brand IN (SELECT brand FROM user_allowed_brands())` matches each brand individually.
- Keep `SECURITY DEFINER`, fixed `search_path`, and the role-to-brand mapping unchanged:
  Customer Support 1Tech Academy / BDM 1Tech Academy -> '1Tech Academy';
  Customer Support Qwikkie / BDM Qwikkie -> 'Qwikkie';
  everyone else -> both brands.
- No policy definitions change — they all already reference this function correctly.
- No grants change — EXECUTE for authenticated is already in place.

3. Data safety
- No tables, columns, or rows are touched. Purely a function-body correction.
*/

CREATE OR REPLACE FUNCTION public.user_allowed_brands()
RETURNS TABLE(brand text)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
SELECT unnest(
  CASE
    WHEN up.role IN ('Customer Support 1Tech Academy', 'BDM 1Tech Academy') THEN ARRAY['1Tech Academy'::text]
    WHEN up.role IN ('Customer Support Qwikkie', 'BDM Qwikkie')              THEN ARRAY['Qwikkie'::text]
    ELSE ARRAY['1Tech Academy'::text, 'Qwikkie'::text]
  END
)
FROM public.user_profiles up
WHERE up.id = auth.uid();
$function$;
