# M4 design system

The M3 routes and workflows use a light-only SKSSF-inspired design system. The archive contains one generic portal workspace mark and its install-icon variants. It contains no verified official SKSSF brand kit. The mark remains provisional and shared. D13 remains open for a supplied, approved identity.

## Tokens

`frontend/public/design-tokens.css` holds the runtime values for the application and offline page. `frontend/src/styles.css` maps semantic aliases, spacing and breakpoints into Tailwind. The foundation, component and current workspace styles reference those values. Browser and manifest colours match the canvas. The static theme bootstrap and preference provider were retired.

| Role | Token and value | Use |
|---|---|---|
| Brand | `--brand #008C45` | Active outlines, accent edges and graphics |
| Action | `--primary #006633`, hover `#005229`, pressed `#004421` | Buttons, links and selected controls |
| Accent | `--accent #17365D`, `--info-bg #EAF0F8` | Keyboard focus and informational text and surfaces |
| Surfaces | `--canvas #F6F8F7`, `--surface #FFFFFF`, `--subtle #F0F3F1`, `--tint #E8F5ED` | Backdrop, panels, neutral secondary surfaces and positive/selected surfaces |
| Text | `--ink #17251E`, `--muted #526174`, `--metadata #64748B` | Main text, secondary text and metadata on white |
| Borders | `--line #E2E8E5`, `--input-line #78897F` | Dividers and control boundaries |
| Warning | `--warning #744400` on `--warning-bg #FFF3D7` | Suspensions, corrections and deadline warnings |
| Danger | `--danger #A12622` on `--danger-bg #FDEEEA`, hover `#861D1A`, pressed `#711915` | Errors, destructive actions and rejected or cancelled records |

| Measurement | Scale |
|---|---|
| Font | System sans serif, with Noto Sans Malayalam, Nirmala UI and Kartika in the fallback stack. Weights 400, 500, 600 and 700. |
| Type in px | 12/18 metadata, 14/20 labels and compact tables, 16/24 body and uncropped mobile inputs, 18/24 card headings, 20/28 section headings, 24/32 page titles on mobile and tablet, 28/36 on desktop, 24/32 tabular statistics. |
| Spacing in px | 4, 8, 12, 16, 20, 24, 32, 40. |
| Shape and size | 6 px controls, 10 px panels, 14 px dialogs and pills for status or counts. 44 px controls, 48 px mobile primary form actions, 16/18/20 px icons, 56 px header and future bottom navigation. |
| Widths | Mobile 320–599 px, tablet 600–1023 px, desktop from 1024 px. Content caps at 1280 px, editors at 760 px. Tables use their available container width to switch to record layout. |
| Focus and layering | 2 px navy outline with 2 px offset. Layers for sticky actions, header, anchored menu, tooltip, toast and skip link. Native modal top layer. |
| Elevation and motion | Border-defined surfaces, compact panel and overlay shadows. 140 ms interface transitions, 800 ms busy spinner cycle and reduced-motion overrides. |

Contrasts were calculated using sRGB token values. White on the action green is 7.12:1, action green on tint 6.35:1, supporting text on canvas 5.93:1 and navy on the canvas 11.43:1. The control border reaches 3.70:1 on white and 3.31:1 on the subtle surface. The brighter green reaches 4.34:1 on white and is reserved for accents. Warning and danger pairs reach 7.42:1 and 6.60:1.

## Component inventory

The paths in this table are relative to `frontend/src/components/`. Existing imports from `ui.jsx` resolve through a shared export module.

| Component | Source | Purpose and variants | Existing consumers and adoption |
|---|---|---|---|
| Button, IconButton, TextLink | `ui/actions.jsx` | Primary, secondary, outline, ghost and destructive actions. Native buttons or links, labeled icon actions, busy and disabled states. | Replaces the previous shared action implementation for all workspaces. `quiet` and `danger` are compatibility names for ghost and destructive. |
| PageContainer, ContentSection, Stack, Grid, SectionDivider, ActionGroup | `ui/layout.jsx` | Workspace, form and narrow widths. Compact stacks, content/form/record/stat grids, dividers and sticky action groups. | Shell content boundary, auth, event and activity editors, evidence sections and records. M5 and M6 can adopt these primitives in redesigned layouts. |
| PageHeader, SectionHeader, Card, StatCard, SummaryCard, InformationRow | `ui/layout.jsx` | Page and section hierarchy, flat panels, numeric summaries and compact information rows. | All workspaces use the shared headers and Cards. Dashboard summaries and KPIs, references and evidence adopt the compact variants. |
| FormField, Input, PasswordInput, Textarea, SearchField, Select, SearchableSelect, OptionList | `ui/forms.jsx` | Native text, number, password, search and select fields, including native multiple selection. Label, hint, required treatment and field error. | Auth, content editors, accounts and scoped choices reuse one field treatment. Searchable selectors keep their existing pagination and abort behavior. |
| Checkbox, Radio, FormSection, DateInput, DateTimeInput, DateRange, FormActions | `ui/forms.jsx` | Native choices, grouped multi-recipient checkboxes, date fields, ranges and action bars. | Event targeting, activity and event editing, rankings, activity review filters, points and reports. |
| DataTable | `ui/data.jsx` | Typed columns, optional sort and renderer, compact rows, scoped row headers, local loading/error/empty slots and pagination. Record layout by default. Scroll variant for intrinsically comparative tables. | Organization, account, event, activity, ranking, audit, points and report tables. Activity title sorting follows the existing API options. |
| StatusIndicator, Badge, NotificationIndicator | `ui/status.jsx` | Lifecycle mapping with meaningful text and icons, compact status tones and unread count. | Organization, account, event, activity, Wing and announcement statuses. Bell trigger includes full unread count in its accessible name. |
| BrandMark, SidebarItem, NavigationGroup, MobileNavItem, Breadcrumbs, BackLink, LinkTabs, ViewSwitch, Pagination | `ui/navigation.jsx` | Shared identity and navigation primitives, current-page semantics, labeled back controls, optional page size and result counts. | Existing sidebar, breadcrumb, tab and form consumers. MobileNavItem is ready for M5 bottom navigation. |
| Overlay, Modal, Drawer, BottomSheet, ConfirmDialog | `overlays.jsx` | Native modal focus containment, focus return, Escape handling, background scroll lock and safe-area scrolling. Destructive confirmation becomes a sheet on phones. | Existing confirmations, navigation drawer, gallery viewer and mobile filters. Unsaved-change prompts retain the shared confirm path. |
| AccountMenu, Dropdown, RowActions, Tabs, Tooltip | `overlays.jsx` | Keyboard-accessible disclosure actions, retained ARIA tabs and associated tooltips. | Account, notifications and account-row actions. M5 can compose more shell menus from these primitives. |
| FilterBar, AdvancedFilters | `ui/filters.jsx` | Inline grids, optional mobile sheet, applied chips and explicit clear, with a disclosure for advanced fields. | All existing filter bars. Notifications use the controlled sheet, and Events and Activities use disclosures for less frequent filters. |
| Alert, Loading, Skeleton, EmptyState, ErrorState, NetworkError, AccessDenied, SessionExpired, UploadProgress | `ui/feedback.jsx` | Semantic notices, localized loading, recovery actions, permission states and native progress. | Auth, events, stored media and the shared workspace states. Structured validation stays available through `AuthForm.jsx`. |
| ToastProvider | `Toast.jsx` | Session-scoped toast using shared alerts and dismissal controls. Safe-area and future bottom-nav offset. | Existing saved/error feedback keeps its account-scoped display. |
| FileUpload, ImagePreview, PhotoGallery, Avatar, AttachmentList | `ui/media.jsx` | Native camera, photo and PDF selection, previews and viewer, captions and document links. | Event and activity evidence, announcements and account identity. Gallery viewer uses existing authorized endpoints, with an original-file link. |
| AnalyticsChart, BarSeries, LineSeries | `AnalyticsChart.jsx` | Shared numeric axis, zero baseline, signed bar scale, chronological line series, labels and accessible values. | Participation, comparison, performance dashboards and points trends. Uses the existing dependency-free SVG charts and M3 measures. |

## Usage

- Compose a workspace with `PageContainer`, `Stack` and `PageHeader`. For a smaller editor use the form width, a `FormSection`, and a `FormActions` bar. Group related data without adding extra panels.
- Use `DataTable` with reliable row IDs and a row-header column. Keep `column.render` and row-action controls identical in the mobile layout. Control sorting through the existing route or API filters so the order applies to the full result set. Use `mobile="scroll"` only when side-by-side comparison needs table geometry.
- Use controlled fields in `FilterBar mobileSheet` so closing or rotating preserves edits. Keep uncommon optional fields inside `AdvancedFilters`. Use the existing filter names and submit handlers.
- Use visible labels, error and hint associations, readable status text and 44 px controls for touch. Preserve focus on the invoking control after dialogs. Allow text growth and keep native selection for date, camera and file inputs.
- Compose `PhotoGallery` from backend-authorized URLs. Retain user captions and review state. Export, attachment and gallery traffic follows the existing network-only routing policy.

## Verification and handoff

Static inspection covered JSX, local imports and re-exports, API call sites, route declarations, CSS tokens, contrast pairs, and the PWA asset and routing references. Backend files and migrations, frontend lockfile, generic mark and licensed Malayalam PDF fonts match M3 byte-for-byte. The archive preserves the current pages and workflows. Browser, keyboard and assistive-technology checks, 320 px through desktop layout inspection, device camera uploads and installed PWA updates remain pending.

M5 can build the new shell using the navigation and overlay primitives. M6–M10 own the full dashboard, organization, event, activity, rankings, report and office page redesigns. M11 owns cross-page mobile adoption and device verification.

## M6 shared feature adoption

| Component | Source | Consumer |
|---|---|---|
| DashboardMetrics, ActionCentre, DashboardDeadlines, RecentAnnouncements, DashboardState | `frontend/src/components/dashboard/DashboardSections.jsx` | Zone and shared local dashboard layouts use consistent totals, action links, record rows and recovery states. |
| DirectorySearch and useDirectoryQuery | `frontend/src/components/DirectorySearch.jsx` | Organizations and Accounts keep server-side search and filters in the URL, with shared controls. |
| OrganizationDirectory, OrganizationOverview, ProfileForm and Lifecycle | `frontend/src/pages/OrganizationsPage.jsx` | Cluster and Unit listings, details, forms, lifecycle confirmations and own read-only profile. |
| AccountForm, AccountFilters and TemporaryPassword | `frontend/src/pages/AccountsPage.jsx` | Global and organization-scoped account directories, editor sheet and one-time credential reveal. |
| OrganizationPicker | `frontend/src/components/OrganizationPicker.jsx` | Lightweight choices shared by account enrollment, the Unit parent selector and the directory’s Cluster filter. |

The dashboard-specific analytics wrapper and announcement-card adapter have been retired. The M4 chart, table and overlay primitives remain shared.

## M7 shared event adoption

| Component | Source | Consumer |
|---|---|---|
| EventRecord, EventSchedule, EventStatus, Deadline, DeadlineTime, RecipientScope, EventCover | `frontend/src/components/events/EventRecord.jsx` | Zone and local event cards, event details, publication preview, M6 deadline lists and calendar time labels. |
| RecipientSelector | `frontend/src/components/events/RecipientSelector.jsx` | Draft targeting and published recipient additions. Uses M3 eligible choices and the existing parent picker. |
| EventCoverField and EventMediaGallery | `frontend/src/components/events/EventCoverField.jsx`, `frontend/src/pages/EventMedia.jsx` | Editor cover preview and upload progress, shared gallery and scoped supporting files. |
| EventParticipation | `frontend/src/components/events/EventParticipation.jsx` | Zone event outcomes, historical assignment metrics and links to scoped reports. |
| CalendarToolbar, MonthCalendar, AgendaList | `frontend/src/pages/EventCalendar.jsx` | Role-aware month and agenda views with keyboard date selection and page-aware date summaries. |
| EventSubmissionAction, ReferenceFields | `frontend/src/components/ActivityParts.jsx`, `frontend/src/components/ReferenceFields.jsx` | Assigned event report state and existing content editors. M8 uses the same activity routes. |

The event table/card switch, duplicated analytics presentation, countdown timer and standalone recipient picker were replaced. The generic record and media primitives remain available to other workspaces.

## M8 shared activity adoption

| Component | Source | Consumer |
|---|---|---|
| ActivityRecord and ActivityContent | `frontend/src/components/activities/ActivityReport.jsx` | Local workspaces, Zone queue, details, revisions and final submission preview. |
| CorrectionNotice and RequirementChecks | `frontend/src/components/activities/ActivityReport.jsx` | Correction instructions, deadlines and server-returned submission checks. |
| ActivityForm and AssignedEventSummary | `frontend/src/pages/ActivityForm.jsx` | One editor for assigned, independent, existing and correction drafts. |
| ActivityMediaEditor | `frontend/src/pages/ActivityMedia.jsx` | Staged evidence, per-file progress and recovery, uploaded evidence and responsive edit actions. |
| FinalSubmission | `frontend/src/components/activities/FinalSubmission.jsx` | Initial and correction previews and confirmations on existing activity routes. |
| ActivityReview and DecisionSheet | `frontend/src/pages/ActivityReview.jsx` | Scoped review and outcomes, version-aware decision sheets and exact points confirmation. |
| ActivityHistory, RevisionHistory, ReviewHistory | `frontend/src/components/activities/ActivityHistory.jsx` | On-demand record history, immutable evidence and ledger links. |
| PhotoGallery navigation | `frontend/src/components/ui/media.jsx` | Activity evidence viewer uses optional Previous and Next controls with a single full-size image. |

The event-shaped activity card, separate table mode, repeated scoring snapshot displays and inline review forms were replaced. M7 event cards and gallery consumers retain their existing presentation.

## M9 points and standings adoption

| Component | Source | Consumer |
|---|---|---|
| PointsAmount, LedgerSummary, TransactionType, TransactionDetails, TransactionActions | `frontend/src/components/points/LedgerPresentation.jsx` | Shared Zone and local ledgers, performance totals, transaction and approval links. |
| PointsChoice | `frontend/src/components/points/PointsChoices.jsx` | Bounded reporting-year, Wing and event choices in ledger, rankings and performance filters. |
| PointsAdjustment, OriginalTransaction and ConfirmPoints | `frontend/src/pages/PointsAdjustment.jsx` | One adjustment and reversal workflow with exact decimals, reason fields and responsive signed confirmation. |
| RankingsPage, RankedRows and LeaderboardScope | `frontend/src/components/points/Leaderboard.jsx` | Separate Cluster and Unit results, tie-preserving server ranks, local standing and historical definition. |
| PerformanceSummary, ParticipationPanel and PerformanceTrends | `frontend/src/pages/Analytics.jsx` | Shared Zone, organization and local performance, using M4 charts and date attribution. |

The old repeated totals, duplicated standing table, raw related-transaction ID input and stacked trend dashboard were replaced. M4 DataTable, FilterBar, BottomSheet and AnalyticsChart remain the shared primitives.

## M10 reports, communication and settings adoption

| Component | Source | M10 usage |
|---|---|---|
| ReportFilters, ReportPreview | `frontend/src/pages/Reports.jsx` | One catalog-driven filter, preview and export workflow for Zone and local reports. Reuses DataTable, AdvancedFilters, PointsAmount and LeaderboardScope. |
| AnnouncementCard, AnnouncementExcerpt, AudienceScope, AnnouncementForm | `frontend/src/pages/Announcements.jsx` | Directory records and on-demand previews, saved audience review, shared versioned draft editor and private attachments. Uses the shared FileUpload, ImagePreview and UploadProgress. |
| RecipientSelector | `frontend/src/components/events/RecipientSelector.jsx` | Shared M7 picker accepts the per-kind announcement limit and preserves selected labels across pages. Existing event behavior remains. |
| NotificationRecord, NotificationState | `frontend/src/pages/Notifications.jsx` | Compact inbox rows and shared unread label for inbox and bell. Replaces the retired generic RecordCard and RecordList module. |
| SettingsWorkspace, AccountSettingsPage | `frontend/src/pages/Workspaces.jsx`, `frontend/src/pages/AuthPages.jsx` | Role-aware settings directory, existing M6 profile and account workspace, and account security actions. |
| ConfigList, ConfigForm, ActivityTable, AuditDetail | `frontend/src/pages/ActivityConfigPage.jsx`, `frontend/src/pages/ActivityConfigForm.jsx`, `frontend/src/pages/ActivityPage.jsx` | Shared Wing and reporting-year forms plus responsive append-only audit records also used by event and organization history. |

## M11 final frontend inventory

The current layout uses `PageContainer`, `PageHeader`, `SectionHeader`, the shared `.form-grid` class and `FormActions`. `RowActions` uses the same viewport threshold as mobile `FilterBar` sheets. `PasswordInput` serves sign-in and password changes. `DataTable` uses explicit numeric column metadata and a keyboard-focusable region for overflow.

The reference inventory above records historical adoption. M11 retires Drawer, Tabs, Tooltip, NavigationGroup, ContentSection, Grid, SectionDivider, Stack, StatCard, SummaryCard and the page-local PasswordEntry. Existing feature-specific record components remain in use.

See the `M11 components` tab in FEATURE_INVENTORY.xlsx for comparable counts and M11_UI_UX_CONSISTENCY_MATRIX.md for current consumers and pending checks.
