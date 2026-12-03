# Project memory

## Product intent & audience

- **1Techlink CRM** — unified operations web app: support ticketing (with SLA math), marketing campaigns, social media publishing, contacts/vendors, projects, surveys, form builder, admin user management.
- Branded around Lagos, Nigeria; three workspaces: 1Tech Academy, Qwikkie, 1TECHLINK Ltd.
- Internal team users (~12 roles: CRM Admin, Customer Support, BDM variants, Head of Digital Media, System Admin, etc.).

## Brand personality & voice

- No project-specific brand/voice context inferred yet.

## Visual design & UX direction

- Tailwind CSS with a token-based design system; Plus Jakarta Sans typography; Recharts for charts; Heroicons/lucide icons; toast notifications.
- Role-driven navigation: central shell loads user profile, filters sidebar/pages by role; live role changes without refresh.

## Decisions, constraints & rationale

- Stack: Next.js 15 / React 19, ~32 pages + 9 server routes, deployed on Netlify; Supabase for auth (email/password) and database (schema via 53 SQL setup files, Aug–Nov 2026).
- Auth is deliberately strict: no session persistence on tab close, 15-min inactivity → Offline, admins can remotely sign users out by deactivating profiles.
- Data access: one large service file (~90+ functions) calling Supabase directly from the browser; safety enforced by database-level rules. Two hand-built mini stores (CRM data, form builder) instead of a state library.
- Social module is the most engineered: per-platform publishers (Facebook/Instagram/LinkedIn/X), daily posting limits, approval → scheduled → published workflow, background publisher with double-post protection.

## Open questions & assumptions

- Whether user is on Bolt Pro/Teams for the Supabase connector (`.env` disappearance mitigated via connector).
- Whether user wants the admin backdoor routes removed/locked (assistant offered this as first fix; no confirmation yet).
- Exact priority order for addressing the codebase debt items.