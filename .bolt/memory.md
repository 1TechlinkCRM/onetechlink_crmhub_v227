# Project memory

## Product intent & audience

- 1Techlink Unified CRM (Next.js, Supabase) — extension project; existing modules preserved and modified in place.
- Two brands: **1Tech Academy** and **Qwikkie**, each with its own support team; strict brand isolation on records, agents, and reports.
- Head of Customer Support (HoCS) supervises both brand teams from one central dashboard with an All Brands / 1Tech Academy / Qwikkie toggle filtering every panel; retains consolidated cross-brand visibility.
- Agents belong to exactly one brand; see only their brand's records; no brand toggle for agents (fixed brand badge instead).
- Auth: sign-in → dashboard; demo accounts seeded via "Setup Accounts" (requires DB master key in settings): support@1techlink.ng (Academy), support2@1techlink.ng (Qwikkie). One designated System Admin: sysadmin@1techlink.ng.
- Legacy accounts resolved: bolade@gmail.com → 1Tech Academy, asdfghjkk@gmail.com → Qwikkie (swap still possible on request).
- Module split: Academy agents get Contacts (full view/add/edit, brand-locked); Qwikkie agents get Vendor Management; HoCS has full vendor write access.
- BDM roles: **BDM 1Tech Academy** (Dashboard + Contacts, brand-locked to Academy) and **BDM Qwikkie** (Dashboard + Vendor Management, brand-locked to Qwikkie). Generic "BDM" and "BDM_Support" roles retired; migrated users: bdm@1techlink.ng & salamibusayo@gmail.com → BDM Academy, bamoral@gmail.com → BDM Qwikkie. Removed BDM_Support accounts: bdm.support@1techlink.ng, adegboyega@gmail.com (had zero linked records; backups + audit entries made).

## Brand personality & voice

- Brand accents: Academy shown in purple, Qwikkie in orange (top bar, sidebar, badge).

## Visual design & UX direction

- Existing CRM design/navigation style is the baseline; no new visual language.
- Create New User form (Account Management page): now exactly four fields — Full Name, Work Email, Temporary Password, Role. Department dropdown and Brand Access toggle removed from create and edit modals; role field note explains role drives module access/dashboard/department/brand. Backend derives brand+department server-side from role, ignores client-sent values.
- New Ticket form: mandatory Brand dropdown first; contact and assignee dropdowns load brand-filtered on selection; changing brand clears previously picked contact/agent and reloads dropdowns; mismatched picks rejected with clear message.
- HoCS dashboard: brand toggle at top filters every card, SLA figure, CSAT/FCR, ticket-health panel, live queue, and per-brand active-agent counts; "All Brands" consolidates without double counting.
- Management dashboard: System Admin team section displays exactly one member (CRM Admin role not counted there).
- Avoid: brand toggles for brand-locked agents, hardcoded brand/agent lists in forms, hiding menus instead of enforcing access, deleting working components, duplicating support modules.

## Decisions, constraints & rationale

- Access control enforced at DB (Supabase RLS + `user_allowed_brands()` helper) + service layer, never UI-only. Role is the sole driver of access; brand association derived from role. Direct-URL/request-parameter module access is blocked server-side.
- Ticket creation: frontend validation + independent backend re-validation of brand, contact brand, agent brand, agent active status before save. Agents cannot be assigned cross-brand tickets.
- RBAC: users cannot self-grant permissions or change brand; roles set only via User Management by manager-level accounts; creating System Admins restricted; account-creation API rejects retired role names. Audit trail records role/permission/brand changes, ticket create/reassign, vendor modifications, System Admin changes, account deletions.
- Data preservation rule: never delete users/contacts/tickets/vendors or reset tables; backup before migrations; removed-role accounts soft-removed with backups and audit entries; historical activity logs preserved (19 remaining accounts intact).
- Old "Customer Support" role value retained for backward compat; stale "Head of Support" role case removed from sidebar. Seeded account admin@qwiks.com.ng has non-standard "Marketing" role (resolves safely; candidate for reassignment).
- HoCS dashboard uses real resolved counts and CSAT averages (were hardcoded 0 and 4.3).
- Preview crash fix: auto-create missing `.next/cache/images` at startup; code-quality warnings ignored by config.
- Small data volumes: ~3 tickets, 14 contacts, 2 vendors.
- Verification constraint: full prod build dies from sandbox OOM (confirmed 10+ attempts: SIGKILL / EAGAIN readdir across default, 3 GB, 1.5 GB, 1 GB heaps; fails at packaging, never a code error). Full TypeScript check is the working verification method — passes cleanly on all touched files; pre-existing warnings in untouched files (integrations, live-chat, admin-ticket-queue, AgentWorkloadPanel).
- Demo login list updated: retired BDM Support credentials removed; both new BDM logins added.

## Open questions & assumptions

- Legacy account brand assignments (bolade→Academy, asdfghjkk→Qwikkie) may need swapping if user intended otherwise.
- Prod build unverified due to sandbox memory limits; must run a build in a proper environment before deploying; live UI click-through of latest role changes not yet done (only code-level/type verification + direct DB query checks) — recommend preview pass.
- Auth mechanism and DB details only partially documented.
- Whether admin@qwiks.com.ng's "Marketing" role should be reassigned via User Management.