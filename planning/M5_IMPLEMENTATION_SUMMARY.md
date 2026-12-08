# Phase M5 implementation summary

M5 replaced the layout around the existing portal pages. The application still uses the M4 light design tokens, generic portal mark, shared components and one organization workspace for Cluster and Unit accounts.

| Source inventory | M4 | M5 |
|---|---:|---:|
| Route patterns, including redirects and not-found fallback | 51 | 52 |
| Direct content routes, excluding redirects and not-found fallback | 49 | 44 |
| Registered API paths | 57 | 57 |

The route count treats `/activity-configuration/:section` and its index as one pattern and expands the distinct Cluster and Unit paths. M5 updates the previously decorative `/` to a session-aware redirect. Five prior content URLs are compatibility aliases. The page-and-navigation matrix records each retained pattern and redirect.

## Layout and navigation

- **Zone desktop** · Dashboard, Organizations, Events, Activities, Points & Rankings, Announcements, Reports and Settings. Organizations groups Clusters, Units and related accounts. Settings groups the role-safe account profile, Zone profile, Wings, reporting years and audit. Points & Rankings links to the existing ledger, adjustments, reversals and analytics.
- **Cluster and Unit desktop** · Home, Events, My Activities, Rankings, Announcements, My Reports and Settings. Both roles use the same navigation configuration and shell. The local Settings view exposes the account and own organization.
- **Desktop from 1024 px** · Sticky toolbar, scrollable expandable sidebar, breadcrumbs, one bell and one account menu. The collapsed sidebar preserves accessible link names and title tooltips. The sidebar footer shows organization context. The main area scrolls with the document.
- **Mobile and tablet at 320–1023 px** · Compact header with a contextual back action, plus fixed Home, Events, Activities, Rankings and More. More opens a focus-managed bottom sheet with authorized destinations, account identity and sign out. A single bell serves all widths. The content reserves navigation height and safe-area space. An on-screen keyboard can suppress the fixed bar and release sticky form actions.
- **Page frames** · M4 headers and consistent outer padding contain dashboards, lists, details and reports. Forms and settings keep narrower widths. Event details group duplication under Page actions and keep their authorized calendar return link.

## Route compatibility

| Existing URL | Destination |
|---|---|
| `/` | Session restoration followed by `/dashboard`, `/login` or `/account/password` |
| `/clusters` | `/organizations?section=clusters` |
| `/units` | `/organizations?section=units` |
| `/accounts` | `/organizations?section=accounts` |
| `/account` | `/settings?section=account` |
| `/organization` | `/settings?section=organization`, with the own-organization panel limited to Cluster and Unit |
| `/activity-configuration` | `/activity-configuration/wings` |

The alias handler preserves existing query parameters and fragments, with the canonical section set by the alias. Create, edit, detail and workflow URLs retain their original role gates. Existing notification links to events, assigned events, activities, points and announcements remain valid.

## Authentication and verification

Sign-in and password changes use a compact authentication layout with the shared portal identity, visibility toggles, native password autocomplete, field messages and session recovery. Protected URLs can resume after sign-in through the same role gates. Temporary passwords still require replacement before entering the workspace. Route links and explicit sign out remain under the M4 navigation guard. The shell retains navigation through recoverable nested route errors.

Static verification checked route patterns and gates, frontend imports and re-exports, API call sites, M4 tokens, PWA paths and asset references. The service worker only adds the Organizations navigation pattern. Its private API, media and export exclusions remain in place. Backend, migrations, lockfile, hosting configuration and licensed Malayalam fonts match M4. Browser navigation, keyboard and assistive-technology behavior, viewport layout, mobile safe areas and installed-PWA behavior remain pending.

M6 can redesign the dashboard and Organizations content inside the new shell. M7–M10 own their assigned page redesigns. M11 owns cross-workspace mobile and PWA verification.
