# M10 · Reports, announcements, notifications and settings

M10 keeps the M4 light design system, the M5 shell, all 52 frontend route patterns and the M3 API contracts. The page inventory's M10 tab records route and query destinations.

## Reports

Reports and My Reports use the authorized server catalog. Select a family, open a view, set its filters and generate a preview. Report links support `/reports?report=<key>`. Zone has all 18 views. Cluster and Unit share 10 views with organization scope from the session.

| Family | Zone views | Available locally |
|---|---|---|
| Organizations | `clusters`, `units`, `profile`, `org_status`, `unit_distribution` | `profile` |
| Events and participation | `events`, `recipients`, `outstanding`, `completion` | `recipients`, `completion` |
| Activities | `activities`, `activity_groups`, `statuses` | `activities`, `statuses` |
| Points | `points`, `points_groups`, `event_points` | `points`, `points_groups` |
| Rankings | `rankings` | `rankings` |
| Annual summary | `annual_summary`, `wing_performance` | Both |

The primary controls expose reporting year and applicable Zone organization scope. Additional controls depend on the view, including Wing, event, status, transaction type and date bounds. Ranking keeps one competition per report, cohort and date controls, and the server's historical eligibility explanation. Unassigned reporting-year data remains selectable.

Preview requests start on explicit generation or pagination. Unapplied edits are flagged. Preview counts, totals and definitions come from the server. Mobile preview rows use the shared record table and render amounts with M9 decimal formatting. PDF and Excel requests reuse the applied preview filters and omit pagination. Export retains session authorization, server audit, Malayalam shaping and the 2,000-row limit. The client checks the binary response before creating a download.

## Announcements and notifications

Zone gets a searchable paginated directory with draft, scheduled, published and archived views. The directory response carries titles, dates and status. An optional quick preview requests details for one selected announcement and presents its excerpt, attachment count and authorized audience summary. Scheduled and visible published views distinguish entries within each server-supplied publication page. The backend supplies no global count for that distinction. Local visibility follows the existing audience-scoped API.

One editor serves creation and draft changes with M7 paginated eligible-recipient selection and explicit page-scoped selection. Editing requires a complete saved audience. Changed scope compares saved and proposed recipients and flags potential expansion before a versioned save. Publication verifies the current version and saved scope against the signed preview. Cover and PDF controls use private file URLs and versioned mutations, report upload progress, and recheck the draft after an uncertain response. The API requires a saved draft before attachments can be uploaded.

The inbox provides all, unread and read lists, with typed icons, search, mark-as-read controls and pagination. Read mutations refresh the open inbox and M5 bell through the existing refresh event. The shell retains one visibility-aware badge poll. Related links use server-authorized destinations.

## Settings

The settings directory groups account and security, the existing M6 organization accounts workspace, Wing and reporting-year management, Zone profile and audit history. Local settings share the existing read-only organization profile. The account identity is read-only through the current API. Password change and sign-out remain available. Portal profile supports the Zone name and displays the configured timezone.

Wing records use searchable lists, minimal forms and guarded lifecycle actions. Reporting years display the current year and retain backend date and overlap validation. The API provides creation and date editing for years. Administrative audit history preserves scoped searches, categories, pagination and contextual record details. Historical committee audit entries remain redacted by the backend.

## Verification and M11 handoff

Static review covered JSX, local imports, route and role gates, report filter names, binary exports, announcement version and token handoffs, attachment paths, notification refresh, settings payloads and CSS token references. Backend, migrations, deployment configuration, lockfile, PWA configuration and licensed fonts are byte-identical to M9. M11 can start the mobile consistency review. Include 320px report rows, long Malayalam text, mobile sheets, upload recovery, safe areas and keyboard/focus behavior. Browser acceptance, real report downloads, publication scheduling, concurrent editing and role-specific workflow verification remain pending.
