# Project memory

## Product intent & audience

- Next.js app backed by Supabase; database schema includes users, tickets, campaigns, and social posts — suggests a social media/campaign management tool (e.g., scheduling or tracking social content), audience not yet confirmed.

## Brand personality & voice

- No project-specific brand/voice context inferred yet.

## Visual design & UX direction

- No design or UX context inferred yet.

## Decisions, constraints & rationale

- Supabase is the backend/data layer; a Supabase client setup exists in the project code, so the app only needs env values to connect.
- A `.env` file (holding Supabase URL + anon key) existed earlier in the session but was found missing from disk afterward — cause unknown. It was intentionally hidden from the code explorer file list while present; the app reads its values normally at runtime.
- Reconnection path agreed with user: obtain Project URL + anon key from Supabase dashboard (Settings → API / Connect) and recreate `.env` (kept hidden); alternative is restoring from Version History.

## Open questions & assumptions

- Confirm whether Supabase is used for auth, database, or both (schema suggests database at minimum).
- Cause of the `.env` disappearance is unresolved.
- Exact product purpose and target audience still to be confirmed.