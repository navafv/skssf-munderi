# M11 · Mobile UX and design consistency

M11 refines the existing light theme, application frame and shared control patterns. The 52 registered route patterns, 44 direct content routes, seven redirects and fallback retain their original registrations and role gates.

## Implemented

- Shared page headers, wrapping tabs, consistent pagination and compact one-column forms improve reflow. Shared data tables expose a named keyboard-scroll region, preserve header associations on record rows and align declared numeric columns. Ranked positions and report and ledger amounts continue to use server values.
- The mobile toolbar uses context-aware return links. Event, activity, announcement, organization and configuration records keep their originating filters where available. Calendar links retain month, day, view and page. Standard edits can return to the existing detail entry. The event publication shortcut clears its one-time preview flag when dismissed.
- Row and page actions use native sheets under 600 px and anchored controls on wider viewports. The existing shell switches to its sidebar at 1024 px. Visual viewport measurements, safe-area padding and the short-dialog scroll mode keep controls accessible in smaller viewports. Dirty-form protection, busy lockout, signed previews and version checks remain.
- Sign-in and password changes share PasswordInput. Password confirmation failures have a field message. Date-only formatting is shared across event schedules, activity details, reporting years and report previews. Zone-local times and exact points remain on their existing formatting paths.
- Uploads use consistent progress announcements without reading every percent aloud. PDF and Excel feedback appears after confirmation of the report file. The offline page offers retry at the current address and a portal-home link. Portal status and install UI stay together across frame transitions within an account.
- Removed 10 unused shared component definitions and replaced the page-local password control. Cleaned up retired drawer, tooltip, tab, card, metric and layout CSS. The existing frontend modules remain reachable and no packaged frontend file was removed.

## Inventory and verification

| Item | M10 | M11 |
|---|---:|---:|
| Packaged frontend files | 101 | 102 |
| JavaScript and JSX modules | 78 | 79 |
| Shared component definitions | 95 | 85 |
| Feature and page component definitions | 160 | 159 |
| Route patterns | 52 | 52 |
| Direct content routes | 44 | 44 |

Component totals count top-level named PascalCase functions and function bindings containing JSX. Shared covers the UI modules, shell, generic components and library providers. Feature covers domain components and pages. Imports, re-exports and lazy aliases are excluded. The added file is the shared viewport hook. See the M11 worksheet in each inventory for the route and component comparisons.

Static review covered all frontend modules, local imports and exports, route and API call sites, responsive CSS, documented UI workflows, and the final archive. All 18 report views and the 10 local report views remain. Backend source, migrations, API call sites, deployment configuration, dependency lockfile, licensed Malayalam fonts, PWA manifest, service worker and cache allowlist were verified against M10.

M12 can begin runtime verification using the included checklist. Browser behavior at the requested widths, zoom, keyboard and safe areas, assistive technology, installed PWA behavior and production-related verification remain pending. The announcement API still supports page-local scheduled presentation. There is no separate authoritative scheduled total.
