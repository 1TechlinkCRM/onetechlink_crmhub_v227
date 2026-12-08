# Project memory

## Product intent & audience

- 1Techlink Unified CRM (Next.js) — extension project, existing modules preserved and modified in place.
- Two brands: **1Tech Academy** and **Qwikkie**. Support split into "Customer Support 1Tech Academy" and "Customer Support Qwikkie".
- Head of Support supervises both brand teams from one central dashboard (overview, brand comparison, per-brand toggle, per-agent performance).
- Agents belong to exactly one brand team; strict brand isolation on records, agents, and reports. System Admin retains user/role/brand assignment rights.
- Auth: sign-in page is entry point → dashboard; demo accounts via "Setup Accounts" button (requires DB "master key" in settings).
- Demo accounts: support@1techlink.ng (Academy), support2@1techlink.ng (Qwikkie).
- Legacy accounts resolved: bolade@gmail.com assigned to 1Tech Academy, asdfghjkk@gmail.com to Qwikkie (user approved option b; noted they could be swapped).

## Brand personality & voice

- Brand accents: Academy shown in purple, Qwikkie in orange (top bar, sidebar, badge).

## Visual design & UX direction

- Existing CRM design/navigation style is the baseline; no new visual language.
- Brand agents: fixed brand badge replaces brand toggle; brand name shown prominently after login; agents auto-routed to their brand workspace; "Start Chat" form auto-locks brand.
- Module split per spec: Academy agents get Contacts; Qwikkie agents get Vendor Management.
- Head of Support: central overview + "All Brands / 1Tech Academy / Qwikkie" toggle filtering every tab (dashboard, team, tickets, activity, performance, reports); Brand Performance Comparison table (volume, resolved, resolution rate, first response, resolution time, SLA, CSAT, escalations, active agents); daily/weekly/monthly performance windows + agent dropdown.
- User Management: brand roles in create/edit forms with auto-locked brand on role selection; org chart shows Head of Customer Support over two brand teams; fixed broken sidebar entry for Head of Support link.
- Avoid: deleting working components, duplicating support modules, hiding menus instead of enforcing access.

## Decisions, constraints & rationale

- Access control enforced at DB (Supabase RLS) and service layer, not UI-hiding only. Brand-aware rules for tickets, contacts, vendors, chat sessions; notes/history/attachments inherit parent ticket brand; write-guard prevents brand-mismatched creation.
- Multi-brand implementation applied end-to-end: DB migration (all four accounts brand-tagged), role definitions, dashboard routing, brand locks on Support Desk + Live Chat.
- All existing records (tickets/contacts/vendors) carry clear brand tags — nothing deleted; visibility scoped by brand via RLS.
- Old "Customer Support" role value retained for backward compatibility, but stale "Head of Support" role case removed from sidebar (role didn't exist).
- Head of Support dashboard fixed to use real resolved counts and CSAT averages (were hardcoded 0 and 4.3); new tickets tagged with the brand being viewed.
- Demo credentials shown on sign-in screen; "Setup Accounts" seeds support1/support2 with correct role+brand via seed API.
- Preview crash fix: auto-create missing `.next/cache/images` folder at startup; code-quality warnings ignored by config, don't block startup.
- Small data volumes: ~3 tickets, 14 contacts, 2 vendors.
- Verification constraint: full prod build dies from sandbox OOM; type-check is the working verification method (clean on touched code).

## Open questions & assumptions

- Legacy account brand assignments (bolade→Academy, asdfghjkk→Qwikkie) may need swapping if user intended otherwise.
- Prod build unverified due to sandbox memory limits; recommend a build in a proper environment.
- Historical assumptions still open: exact preview failure mode unconfirmed until fix verified in preview; auth mechanism and DB details only partially documented.