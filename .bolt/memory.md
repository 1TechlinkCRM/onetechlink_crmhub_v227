# Project memory

## Product intent & audience

- Next.js app with authentication flow: sign-in page is the entry point (start page redirects to it), leading to a dashboard after login.
- Includes demo accounts: a "Setup Accounts" button creates demo login credentials; sign-in screen displays demo credentials.

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- Sign-in screen should render a login form with demo credentials visible.
- Start page briefly flashes blank before redirecting to sign-in; a loading indicator is planned to smooth this handoff.

## Decisions, constraints & rationale

- App requires a database "master key" credential in project settings for the "Setup Accounts" flow to work; it was missing from settings (planned fix).
- Code-quality warnings exist in the project but are configured to be ignored — they do not block startup.
- Missing preview symptom triaged as likely a startup error or environment hiccup, not lost work; build output used to surface hidden runtime errors.

## Open questions & assumptions

- Exact preview failure mode unconfirmed: blank/white page vs. stuck "Your preview will appear here" vs. error message.
- Awaiting terminal error output (if any) to pinpoint cause.
- Assumption: hard refresh / new tab may resolve temporary preview startup failures.
- Auth mechanism and database details not yet documented in detail.