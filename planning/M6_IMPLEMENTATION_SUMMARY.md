# Phase M6 implementation summary

M6 redesigned the Zone dashboard, shared Cluster and Unit home, and organization management inside the M5 shell. The archive retains 52 route patterns, 44 direct content destinations and 57 API paths. Dashboard links use existing route parameters and permission gates.

## Dashboards

- The Zone dashboard combines Active Clusters, Active Units, Ongoing events and Awaiting review with direct links for pending/resubmitted reviews, event drafts and submission deadlines. The active Unit count uses the recorded status and identifies Units blocked by a parent Cluster. Quick actions open the existing creation workflows. The announcement preview lists the titles returned to the current account.
- The participation section presents completed and eligible assigned-event places for Clusters and Units. Reporting-year selection uses the existing year picker and consolidated `dashboard/?reporting_year=…` request. The all-years operational overview stays independent of the selected reporting year. The full analytics link carries the selected year.
- Cluster and Unit share one home. It surfaces correction requests, pending assigned reports, activity drafts, own net points and same-type rank. Deadline actions use the existing activity ID and preparation/submission availability. When the API exposes only a total, the action links to the scoped queue. Corrections open the existing report or queue so the review workflow continues to gate correction draft creation.
- The initial load uses one dashboard request per role. Reporting-year choices and the filtered response are requested on demand. Dashboard-only chart wrappers, stacked rollups and full announcement cards were replaced. Recent local event changes are available in a compact disclosure.

## Organizations and accounts

- The Organizations workspace keeps the M5 Clusters, Units and Accounts tabs. Each directory uses server pagination and filter capabilities, URL-backed filters, debounced search, existing request cancellation and clear actions. The shared table displays mobile record rows and contextual action menus with the same data.
- Shared create and edit forms keep only the organization name and parent Cluster where required. Zone accounts manage organizations. Unit creation and transfer use eligible Cluster choices. Existing and preselected parent values carry into the editor. Archived Units can retain and display their current parent. Transfer confirmation keeps existing session-revocation messaging.
- Organization details show status, parent, related counts and contextual tabs. Lifecycle actions use the server’s available actions, signed impact preview, mandatory reason and conflict refresh. Directory results omit internal codes. The read-only local profile shows organization type and status and includes the parent for Unit accounts.
- Account editing uses a responsive sheet. Contextual creation supplies the organization and matching role and keeps optional identity fields in a disclosure. Row menus follow backend capabilities for edits, activation, suspension and resets. Temporary credentials remain in memory for one explicitly revealed handoff. Existing strength, account protection, reason, and session-invalidation rules are preserved.

## Verification and M7 handoff

Source inspection covered JSX, imports, route destinations, dashboard response fields, directory and lifecycle authorization, CSS variables and archive contents. Backend source, migrations, API declarations, dependency files, M5 shell, deployment configuration and licensed fonts match M5. Browser navigation, mobile layouts, keyboard operation and protected workflows remain pending runtime verification.

List responses omit per-row Unit/account counts and signed lifecycle capabilities. Details and previews provide those values, so the directory avoids per-row API requests. The dashboard omits pending-event draft totals and standalone activity draft identities. The draft links use filtered existing workspaces. M7 can redesign Events and Calendar using unchanged M3 contracts, including the existing event links and the draft status parameter.
