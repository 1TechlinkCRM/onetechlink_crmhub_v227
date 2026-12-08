/*
# Multi-brand customer support structure — part 1: new roles

1. Enum changes
- Add "Customer Support 1Tech Academy" and "Customer Support Qwikkie" to the
  `user_role_type` enum. The existing "Customer Support" value is RETAINED for
  backward compatibility; no existing role value is removed.

2. Why a separate migration
Postgres cannot USE a newly added enum value in the same transaction that adds it,
so the data updates and policy changes follow in part 2.

3. Security
None yet — this migration only extends the role list.

4. Notes
- Idempotent: each value is added only if missing.
- No tables, columns or data are dropped. Real records are preserved.
*/

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'Customer Support 1Tech Academy' AND enumtypid = 'user_role_type'::regtype) THEN
    ALTER TYPE user_role_type ADD VALUE 'Customer Support 1Tech Academy';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'Customer Support Qwikkie' AND enumtypid = 'user_role_type'::regtype) THEN
    ALTER TYPE user_role_type ADD VALUE 'Customer Support Qwikkie';
  END IF;
END $$;
