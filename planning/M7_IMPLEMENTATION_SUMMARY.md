# Phase M7 implementation summary

M7 redesigns event management, the shared Cluster and Unit assigned-event workspace, and the role-aware calendar. It retains all 52 registered route patterns, 44 direct content destinations, and 57 API paths. Existing notification links and M6 dashboard links remain valid.

## Events and assignments

- Zone Events has compact cards, searchable server pagination, All/Draft/Upcoming/Ongoing views, collapsible filters, and state-aware actions. Cluster and Unit share the same directory, with pending reports, deadlines, closed and cancelled history under existing permissions, and shortcuts to own assigned drafts and corrections.
- The create/edit form groups information, schedule, recipient scope, and optional details. Start, optional end, deadline and optional scheduled publication use the Zone timezone. The API continues to own submission opening and reporting-year assignment. Published edits send only changed descriptive fields.
- The shared recipient selector uses paginated eligible choices, grouped organization types, search, an optional parent Cluster filter, selected counts and removal. Select-all applies only to the displayed page. Publication uses a server-signed preview with actual recipient counts, schedule, default points and rule disclosures. A stale preview requires review and confirmation again. Published additions and withdrawals retain their required reasons and backend validation.
- Cover changes use the existing private media endpoint, shared picker, preview and progress indicator. Draft details are saved first so a failed cover change can be retried against the existing draft. The media tab keeps authorized reference images and PDFs, visibility controls, replacements and removal.
- Details show dates, deadline, description, Wing and optional venue, with focused recipient, participation, media and history sections for Zone. Participation uses server-computed eligible cohorts and report outcomes. Event report links enter the existing activity filters. Local details prioritize the own-report action. Correction timing and eligibility continue to be validated in the activity workspace.

## Calendar and handoff

The calendar uses one role-aware response per month, entry type and page. The month grid supports keyboard date navigation and a compact mobile marker layout. A selected-date agenda and full month agenda identify multi-day events, submission openings and deadlines, corrections and authorized announcements. Calendar labels state when a date has no entries on the current server page. Links back from event details preserve the selected date, page and view.

M3 supports lifecycle, event phase and deadline-window filters. Arbitrary date range searches and event restore have no corresponding contract. Event lists expose recipient scope, with authoritative counts from signed publication previews and participation. Existing recipient names resolve from loaded choices, with reference fallback for off-page saved selections.

Static inspection covered JSX and imports, API fields, role gates, URL inputs, CSS and archive contents. Backend source, migrations, dependency lockfile, hosting configuration, licensed fonts, and M5 shell assets match M6. Browser scenarios, mobile/keyboard interaction, publication conflict, cover retry and calendar visibility remain pending runtime verification. M8 can reuse the event-to-report links and workflow state as it redesigns the activity and review pages.
