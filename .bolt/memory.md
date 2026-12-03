# Project memory

## Product intent & audience

- Next.js app backed by Supabase; database schema includes users, tickets, campaigns, and social posts — suggests a social media/campaign management tool (e.g., scheduling or tracking social content), audience not yet confirmed.
- User migrated from another AI platform where they linked Supabase via a connector; expects a similar connector-based workflow here.

## Brand personality & voice

- No project-specific brand/voice context inferred yet.

## Visual design & UX direction

- No design or UX context inferred yet.

## Decisions, constraints & rationale

- Supabase is the backend/data layer; a Supabase client setup exists in the project code, so the app only needs env values to connect.
- A `.env` file (holding Supabase URL + anon key) existed earlier in the session but was found missing from disk afterward — cause unknown. It was intentionally hidden from the code explorer file list while present; the app reads its values normally at runtime.
- Reconnection path agreed with user: connect via Bolt's built-in Supabase connector (database icon → Advanced tab → connect account → select existing project → Connect project). Bolt then fills in connection settings automatically, eliminating the need to manually recreate the missing `.env`.
- Constraint: attaching an existing Supabase database requires a Bolt Pro or Teams plan; free plan only offers Bolt's managed database. User must connect their own project rather than create a fresh Bolt database, since the schema lives in Supabase and replacing/overwriting could lose data.

## Open questions & assumptions

- Confirm whether Supabase is used for auth, database, or both (schema suggests database at minimum).
- Cause of the `.env` disappearance is unresolved (mitigated by connector approach).
- Exact product purpose and target audience still to be confirmed.
- Whether the user is on (or will upgrade to) a Bolt Pro/Teams plan for the Supabase connector.