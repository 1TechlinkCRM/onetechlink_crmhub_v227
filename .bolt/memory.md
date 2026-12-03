# Project memory

## Product intent & audience

- Project is a Next.js app (framework confirmed); details of purpose not yet established.

## Brand personality & voice

- No project-specific brand/voice context inferred yet.

## Visual design & UX direction

- No design or UX context inferred yet.

## Decisions, constraints & rationale

- Project includes a `.env` file in the repo root (~1 KB), containing secrets (e.g., Supabase keys); it is intentionally hidden from the code explorer file list, and the app reads its values normally at runtime.
- Supabase appears to be part of the stack (referenced in env secrets).

## Open questions & assumptions

- Assumption: Supabase is the backend/data layer; confirm whether it's used for auth, database, or both.
- Product purpose, target audience, and design direction are still unknown.