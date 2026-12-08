# Responsive layout and page structure

## Shell

| Viewport | Layout |
|---|---|
| 320–599 | Full-width column, 12–16 px padding, 52–56 px header with SKSSF identity, notification and account actions. Fixed 56 px bottom navigation plus safe-area padding. Account and More open bounded sheets. |
| 600–1023 | 20–24 px padding, two columns only for independent sections, optional compact rail at 900 px if labels remain accessible. Keep app navigation predictable when rotating. |
| 1024+ | Sidebar about 220 px with role labels, subtle active state and one nested level if needed. Topbar about 60 px, no repeating identity headings. Content max 1280 px, editor max 760 px, 24–32 px horizontal padding. Use contextual side panels for workflows where they fit. |

Zone destinations are Dashboard, Organizations, Events, Activities, Points & Rankings, Announcements, Reports and Settings. Mobile tabs are Dashboard, Events, Activities, Rankings and More. Cluster/Unit destinations are Home, Events, My Activities, Rankings, Announcements, My Reports and Settings. Mobile tabs are Home, Events, Activities, Rankings and More. Header bell remains available and opens Notifications. Organization account list stays under Organizations. All user settings and read-only identity are under Settings. Wings, Reporting years and Audit appear in Zone Settings.

Provide bottom padding for navigation, keyboard and sticky CTA. When editing, a sticky action bar may replace persistent navigation while the keyboard is present, with an accessible back or cancel action. Use dynamic viewport units and env(safe-area-inset-*) where applicable. Bound sheets to visible height. Scroll focused inputs above keyboard and preserve focus after steps. Avoid horizontal page scroll at 320 px. Use native date/file controls where useful and no hover-only workflows. Keep shapes stable for async loading and use offline shell with retry.

## Page and mobile wireframes

Read each mobile column from top to bottom. The page/nav matrix provides the route and data mapping.

| Page type | Desktop | Mobile layout order |
|---|---|---|
| Home / Dashboard | Header and role primary action, task queue in main column, concise KPIs and next dates beside it. Zone review counts. Local own pending/deadline/correction and rank. | App header → one priority action → upcoming work → two compact totals → recent/announcement teaser → bottom tabs. |
| Events | Page title and Zone Create, List/Calendar, search and compact filters, rows with date/status/deadline. | Header → Events and create action as allowed → List/Calendar toggle → search + Filters sheet → event cards with deadline and status → pagination. Calendar defaults to agenda, month grid optional. |
| Event details | Status/date header, description and files, Zone roster/history or local eligibility summary. Contextual actions beside title. | Back → title + status → date/venue/deadline → description → files → contextual options. Sticky Report/Resume or Zone primary action. |
| Activity directory | Local and Zone share list base. Zone queue defaults to need review. Local owns drafts and corrections. | Header → My Activities or Review queue → New action when allowed → status tabs → search/filters sheet → vertical record cards. |
| Activity submission | Single-column editor, optional readiness rail on wide screens. Inherited event/organization visible one time. | Back and Draft status → compact assignment block → title/date/wing when editable → report → photo picker and previews → optional Instagram/PDF collapsed group → Save draft / Submit action bar. |
| Activity details | Summary and evidence in main column, revision and outcome rail. | Back → title and state → submission timing → evidence → reviewer outcome → collapsed revision history → Continue or Revise when eligible. |
| Activity review | Same detail with evidence/snapshot and decision rail. Revision selector labels exact version. | Back → status and org → report/photos/documents → revision/history → Review sticky CTA → decision sheet with reason or approval amount. |
| Rankings and points | Year/type/wing filters, compact ranking table, own position, points tab. Zone adjustments via side panel. | Title → year and allowed type → own rank/points card → leaderboard card rows → filter sheet for optional Wing. Points tab displays amount, kind, reason and date. |
| Reports | Families in compact list/selector, one report filter bar and paged preview, export controls. | Title → family and report select → filter chips and filter sheet → summary totals → preview cards → Export PDF / Excel sheet. |
| Settings | Account/organization sections. Zone Wings, Reporting years and audit on purpose-built tab panels. | Title → Profile/password → Organization → Zone-only links grouped by activity setup and audit. Edit forms full-width and audit detail in sheet. |
| Organizations | Cluster/Unit/Accounts tabs, search and compact list, inline create/edit drawer, side detail with status/actions. | Title → kind tabs → search and Filters → name/code/parent/status cards → Create or row actions. Use full-height edit sheet when needed. |
| Announcements / Notifications | List/detail with audience controls for Zone, notification groups and unread filters. | Header → title → mobile-readable list with title/date/unread state → scoped detail or attachment. For Zone, composer stacks audience picker, content and short actions. |
| Sign-in / password | Constrained centered form with shared identity and meaningful errors. | Identity → username/password or change-password inputs → primary CTA. Put navigation aside while completing required password change. |

Verify layout at 320, 390, 768, 1024 and 1440 px, portrait/landscape PWA, real device uploads, keyboard overlay, safe areas and reduced motion. Treat these as later implementation checks.
