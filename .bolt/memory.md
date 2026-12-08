# Project memory

## Product intent & audience

- 1Techlink Unified CRM (Next.js) — extension project, not a rebuild. Existing modules must be preserved and modified in place.
- Multi-brand structure: company operates two brands, **1Tech Academy** and **Qwikkie**. Customer Support role is being split into "Customer Support 1Tech Academy" and "Customer Support Qwikkie".
- Head of Support role supervises both brand teams from one central dashboard (overall overview, brand comparison, per-brand monitoring via toggle, per-agent performance with filters by brand/agent/period).
- Agents belong to exactly one brand team; strict brand isolation on records, agents, and reports. System Admin retains user/role/brand assignment rights.
- Auth flow: sign-in page is entry point (start page redirects), leading to dashboard. Demo accounts via "Setup Accounts" button (requires database "master key" in project settings).
- Demo accounts: support@1techlink.ng (treated as support1) → 1Tech Academy role; support2@1techlink.ng → Qwikkie role. Two legacy real accounts (bolade@gmail.com, asdfghjkk@gmail.com) remain on generic "Customer Support" role by default pending user decision.

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- Existing CRM design/navigation style is the baseline; no new visual language.
- Brand-specific agents: brand toggle replaced with fixed brand badge; brand name shown prominently in top bar after login; agents auto-routed to their brand workspace.
- Head of Support: central overview + brand toggle filtering existing tabs (team, tickets, activity, performance, reports) — reuse existing screens rather than duplicating modules.
- User Management includes an account-hierarchy diagram (Head of Support → two brand teams) to be updated.
- Avoid: deleting working components, duplicating support modules, hiding menus instead of enforcing access.

## Decisions, constraints & rationale

- Access control must be enforced at database (Supabase RLS) and backend/service-layer levels, not UI hiding only. Brand-aware rules for tickets, contacts, vendors, chat sessions; ticket notes/history/attachments inherit parent ticket brand; agent visibility filtered by brand; write-guard prevents brand-mismatched record creation.
- Old "Customer Support" role value retained (not removed) for backward compatibility.
- Existing records: keep clearly-branded ones; delete records with unclear brand association rather than guessing (user-approved approach), reporting deletions first.
- Choosing a brand-specific role in user creation locks the brand automatically.
- Preview failure root cause identified: missing `.next/cache/images` folder crashes app on image requests; fix is auto-creating that folder at startup.
- Code-quality warnings ignored by config; do not block startup.
- Data volumes small: ~3 tickets, 14 contacts, 2 vendors.

## Open questions & assumptions

- Awaiting user approval of the multi-brand proposal and answer on legacy "Customer Support" accounts (default: leave as-is on legacy role).
- Implementation plan has been presented; database, RLS, and interface changes not yet applied.
- Historical assumptions still open: exact preview failure mode unconfirmed until fix verified; auth mechanism and database details only partially documented.