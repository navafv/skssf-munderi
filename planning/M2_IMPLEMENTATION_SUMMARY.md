# Phase M2 implementation summary

| Source inventory | M1 | M2 |
|---|---:|---:|
| Application-owned models | 32 | 24 |
| Model fields | 384 | 262 |
| Registered API paths | 135 | 107 |
| Application migration files | 21 | 33 |

Counts include Django User fields and generated primary keys. They exclude implicit relation tables, framework-owned models, the SQL-only retention archive and retired physical tables. M1 was the source baseline. The updated workbooks carry the actual M2 changes alongside the original findings and target mappings.

## Implemented

- Removed live CommitteeMember, Designation, Appointment, CommitteeTerm, ReportingPeriod, EventCategory, Policy, PolicyRevision and ZoneSettings models. Added ReportingYear, consolidated the operating timezone into Zone and changed Wing lifecycle to one status field.
- Removed organization and Wing logo and branding columns, profile contact/address/description, Event summary/instructions/guidelines/organizer/contact/featured and policy override columns, matching obsolete Activity fields and Announcement priority/featured. Venue and participant count remain optional on new activity workflows. Supporting event descriptions remain available after text consolidation. Organization and Event codes are generated for new records. Existing codes retain their values and lookup role.
- Removed 30 API paths and added two year paths using the existing configuration API. Removed seven backend files for committee management, logo actions and term/period dependency checks. Kept the committee app label solely for its original migration graph and storage callable shim. Shared input, security and upload helpers now live in retained apps.
- Kept the three account roles and original session, authorization, private file, audit and ledger safeguards. Retained same-type rankings, points adjustments and reversals, all six report families, PDF/XLSX with Malayalam fonts, and the Render reminder runner. Legacy customized reminder offsets still apply to surviving rules. The editor and term notices are retired.
- New approvals require points entered or confirmed by a Zone reviewer. An Event can freeze a default suggestion at publish time. Standalone adjustments select a reporting year. Related awards, adjustments and reversals inherit attribution. Existing scoring and submission snapshots keep their historical behavior.
- Removed unavailable committee/reminder pages, branding fields and category/period/policy controls. Existing page layout and role navigation remain, with year management in Activity configuration and Unassigned filters available on historical lists and reports.

## Forward migration and preservation

1. Add ReportingYear, Zone timezone, Wing status, Event default points and nullable year keys. PostgreSQL enforces disjoint inclusive year ranges. Zone edits use the existing mutation lock and protect linked date boundaries. Configure an explicit current year for new work.
2. In one archival transaction, capture removed live columns in append-only m2_legacy_fields. Keep nine retired physical tables with original IDs and write-blocking triggers after retiring their Django state. No binary file is deleted or relocated. Preserve original metadata needed for retention and backup, including logo keys and removed classification IDs.
3. Seed only non-overlapping, explicitly annual legacy windows with a full-year date span. Map event dates in their preserved timezone, assigned activities from the event, independent activities from their recorded dates, linked ledger rows from their activity or event and standalone ledger rows from a verified annual period. Reversals use the original transaction’s year. The migration briefly suspends two named historical write triggers under exclusive transactional locks for controlled year updates, then restores them before commit. Other immutable history remains protected.
4. Preserve ambiguous rows without a reporting-year key. Unfiltered and Unassigned views continue to include them under existing permissions. Keep finalized evidence, all points rows and original Unit placement, including unknown parents. New assigned reports use the historical assignment parent, even after a Unit move. Existing publication and submission deadlines remain exact.
5. Rehearse the complete graph on an isolated PostgreSQL restore before any deployment. Stop application traffic and the reminder job across the breaking cutover. Use matched Neon and Render disk backups with both upload roots. Compare row counts, amount totals, revision payloads, file manifest, years and permissions. Migrations that remove old columns are forward-only as a release sequence. Rollback after the archive step requires a matched pre-M2 database and disk restore plus the previous application release, with reconciliation of any new writes.

## Verification and follow-up

Static checks covered Python syntax, first-party imports, the migration dependency graph, field declarations compared with migration state, JSX and relative imports, and registered API paths. The archive preserves the dependency files, lockfile, hosting configuration, font binaries and licenses. Migrations, application runtime, proxy/media behavior and exports have yet to be exercised on an isolated restore.

M3 can use the resulting source and inventory to consolidate contracts and action flows. The draft/revision/media separation, evidence snapshots, organization code and date columns retain integrity and compatibility during M2. Confirm the reporting-year crosswalk for unresolved historic records, the adopted annual boundaries, restricted retention for retired personal data and media, and the isolated runtime acceptance results before production cutover. M4–M11 own the visual redesign, navigation changes and final report interface.
