# Phase M1 — Product simplification and target architecture

Source reviewed is the supplied SKSSF Munderi cloud deployment archive. M1 records a static source audit and a proposed design. The archive preserves the original 215 files. The application and the deployed Neon, Render and Vercel services were outside execution scope.

| Measure | Existing | Proposed |
|---|---:|---:|
| Application-owned models | 32 | 21 |
| Model fields | 384 | 183 |
| React route patterns | 59 | 23 |
| Screen route patterns | 57 | 21 |
| Registered API paths | 135 | 51 |
| Explicit API method/path operations | 170 | 75 |
| Report keys | 28 | 10 within six families |

Fields include Django User's inherited fields and two many-to-many declarations, one field per declared FK and generated primary keys. Excludes framework-only tables, implicit relation tables, reverse relations and JSON keys. Counts replay 21 app migrations and cross-check live model definitions. Route counts expand the Cluster/Unit loop and count the nested configuration index once. Screen counts exclude redirects and the 404 catch-all. API paths expand Django URL registration loops, count parameterized routes once and exclude admin, implicit HEAD and OPTIONS, and committee method branches that immediately return 405. Target counts describe the proposed baseline pending decisions.

## Decisions and implementation sequence

Remove organization and Wing logo customization, committee people/appointments/designations, committee terms, EventCategory and category-dependent surfaces, policy editors, theme switching and redundant settings. Use one light SKSSF-inspired identity. Simplify accounts and organizations, targeted events, activity drafting/evidence, review decisions, the ledger, annual reports, announcements, notifications and mobile navigation. Keep reports in six families: Organizations, Events and participation, Activities, Points, Rankings and Annual summary.

The proposed scoring flow allows an optional event suggestion and requires Zone reviewer confirmation of the award. Historical scoring rules and evidence remain traceable. Maintain separate Cluster and Unit rankings, zero/negative totals, exact decimals and reversals. Default points, yearly attribution, the field minimums and existing policy transition await decisions.

M2 is ready for design review. Select the database strategy, agree annual mapping and obtain the relevant approvals before schema changes. The source cannot establish whether Neon is disposable, how many records exist, which customized policies are live, or whether all media bytes are intact. Data risks include stale historical parentage, missing media, frozen policy semantics, immutable triggers and unmatched DB/disk rollback.

## Reading order

- USER_DECISIONS_REQUIRED.md for unresolved choices and their consequences.
- TARGET_DATABASE_SCHEMA.md, DATABASE_ERD.md and DATABASE_MIGRATION_PLAN.md for model and data changes.
- FEATURE_INVENTORY.xlsx for 54 feature groups, every report key, dashboard and analytics mapping, component usage candidates, migrations and archive coverage. DATABASE_FIELD_AUDIT.xlsx for fields and constraints. Spreadsheet trace columns provide source leads and references. A field name shared by multiple models may appear in more than one consumer, and derived/serialized uses may have aliases.
- REMOVAL_DEPENDENCY_MATRIX.xlsx, API_SIMPLIFICATION_MATRIX.xlsx, PAGE_AND_NAVIGATION_MATRIX.xlsx and ROLE_PERMISSION_MATRIX.xlsx for cutover contracts.
- SIMPLIFIED_FORM_SPECIFICATIONS.md, UI_UX_DESIGN_SYSTEM.md, RESPONSIVE_LAYOUT_SPECIFICATIONS.md and REPORTS_AND_POINTS_SPECIFICATION.md for UX acceptance and behavior.
- IMPLEMENTATION_ROADMAP.md for M2–M12 sequencing, phase responsibilities, verification and deployment risks.

## Source findings with high cutover impact

- Organization access uses role-matched owner plus effective organization status, including a Unit's parent. Lock and session-revocation rules cover account changes and lifecycle. See backend/accounts/{models,permissions,security,account_views}.py and backend/organizations/services.py.
- Committees provide shared private file delivery and several helpers imported by retained features. The old migration graph references the original file storage callable. See backend/committees/{storage,views}.py and the migrations tab.
- Activity corrections create new immutable snapshots with separate draft/media models. The database itself protects posted evidence and points. See backend/activities/migrations/0003_submission_revisions.py and backend/reviews/{models,revisions}.py.
- Historical ranking uses creation cutoff and can include suspended or archived organizations because historical effective eligibility cannot be reconstructed. Older Unit assignment parent FK can be unset. See backend/reviews/rankings.py and backend/zone_events/migrations/0002_assignment_parent.py.
- Report files use shared data definitions. The source has bundled Noto Sans Malayalam and shaping support, with export audit and scope checks. See backend/portal_updates/{reports,exporters,pdf_text}.py.
- PWA caches an allowlisted offline shell and uses network for private namespaces. The route and asset allowlists mention old paths and theme.js. See frontend/{pwa.build.js,service-worker.js,vercel.json}.

## M2 implementation record

See M2_IMPLEMENTATION_SUMMARY.md and the **M2 status** tabs in the updated workbooks for the implemented inventory, the forward migration graph and the remaining approval/verification items. The proposed M1 counts above remain design estimates.
