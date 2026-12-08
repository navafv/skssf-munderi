# Phase M3 implementation summary

| Source measure | M2 | M3 |
|---|---:|---:|
| API paths | 107 | 57 |
| Explicit HTTP method contracts | 133 | 85 |
| Application-owned models | 24 | 24 |
| Model fields | 262 | 262 |
| Application migration files | 33 | 33 |
| Report catalog entries | 26 | 18 |

API counts follow the declared Django path patterns. They exclude admin and implicit HEAD/OPTIONS and count a validated Cluster/Unit resource pattern once. Of the 107 paths, 23 remain at the same address, 84 retired, and 34 canonical paths were introduced. The M3 contracts and endpoint audit sheets in API_SIMPLIFICATION_MATRIX.xlsx link each old path to its replacement and list methods, inputs, responses, access, consumers and source. The earlier inventories retain their original baselines.

## Contract and workflow changes

- Lists use `count`, `next`, `previous` and `results` for paginated records. Search uses `search`; explicit filters and sort values are validated where supported. Choice endpoints expose ID and label when that suffices. Workflow responses keep only the relevant summary or record. Field validation, permission errors, stale-version conflicts, and the session-expiry and password-change codes retain their existing meaning. Multipart uploads, API binary downloads and sensitive signed confirmations keep the existing request protections.
- Accounts use one administration API with an explicit organization scope and one paginated picker. The server generates organization codes and supplies the Zone identity. Zone settings, own profile, and subject-filtered administrative audit use shared contracts.
- Events save through the collection and member paths. The server manages the opening time for new drafts using publication scheduling. Historical opening timestamps are preserved. The event action path handles publication, duplication, deadline extension and lifecycle. Audience and file authorization remain scoped. The calendar retains events and deadlines, correction due dates and announcement dates.
- Assigned drafts inherit organization, event, Wing and reporting year. The client omits unchanged event defaults and requests the checklist at final preview. Draft and correction handling share paths with an explicit mode. File access distinguishes draft, correction and frozen revision IDs. Stored scoring and submission policies are projected to display fields for the browser.
- A Zone reviewer can decide directly on a submitted or resubmitted revision. Start review remains available to track an in-progress review. New approvals confirm or enter points, corrections and rejections require a reason, and legacy scoring and award reversals use signed previews. Manual adjustments use the points collection for preview and commit. A reversal preview validates the original transaction. All commits retain locks, immutable evidence, Decimal amounts and existing duplicate protection.
- Role dashboards return scoped performance, up to three announcements and operational summaries together. Recent notification items are lean. Organization choices select parent/Zone rows in the same query. The points editor loads linked activity choices after choosing an organization. Reports and rankings calculate across the full eligible population before pagination when applicable.
- The report catalog groups 18 views into Organizations, Events and participation, Activities, Points, Rankings, and Annual summary. Activity type, status and timing filters replace the separate assigned, independent, approved, rejected and timeliness entries. Transaction-type filters replace awards, adjustments and reversals exports. PDF and Excel use the preview dataset. Calculation and audience scope, 2,000-row export limit, Malayalam shaping, cell sanitization and export audit remain in place.
- Announcement draft, audience preview/actions and attachments are consolidated. One notification write accepts a specific record or an explicit mark-all action. It reauthorizes navigation when opening a related record. Per-account state, recipient snapshots, scheduled visibility, reminder deduplication and historical audit rows remain.

## Database decisions

The database audit records the target and actual field counts for every live model. The 79-field gap is relative to the proposed 183-field architecture, which also combined typed evidence and lifecycle fields into fewer records. CorrectionDraft holds versioned edits tied to the exact correction request. RevisionAsset separates draft uploads from immutable submitted evidence and protects shared private files during replacement or cleanup. ReminderRule preserves stored offsets and enablement for scheduled reminders without a configuration screen. Retained fields support scheduled publication and exact deadlines, scope and historical parent attribution, file lifecycle, revision concurrency, ledger idempotency and signed announcement audiences. No database structure or migration files changed in M3.

## Verification and M4 handoff

Static verification covered Python and JSX, local imports, URL declarations and handlers, changed frontend callers, model fields and relations against migration state, and migration dependencies. The package retains the M2 migration chain, hosting configuration, lockfiles, Malayalam fonts, licenses and offline-only shell. Runtime verification, migration rehearsal, proxy/private-file behavior, exports and PWA upgrade remain pending. Rehearse the M2 forward chain on an isolated matched database and media restore if the environment has not applied it. Confirm the ambiguous reporting-year crosswalk and legacy retention before production use.

M4 can use the M3 contracts for design-system work. M5–M11 own the new navigation, page layouts, final mobile interaction patterns and report presentation. Roll out the matching backend and frontend in the same maintenance window as planned in DEPLOYMENT.md.
