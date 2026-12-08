# SKSSF light design system

## Brand and contrast

The archive contains a generic portal-window mark in frontend/public/icons/portal.svg, PNG variants and a configurable Zone logo path. The shipped files provide no verified official SKSSF brand asset. Use a shared text identity and a single provisional app mark pending D13. Preserve one identity across the shell, login, exports, install icon and offline page.

| Token | Value | Use |
|---|---|---|
| brand | #008C45 | Provisional green for active indicators, icons and emphasis with appropriate contrast. |
| action | #006633 | Primary button, link and selected-control text. Use white button text. |
| action-hover | #005229 | Hover and pressed layers, with white text. |
| accent / focus | #17365D | Focus ring and selected keyboard emphasis. |
| canvas | #F6F8F7 | Application backdrop. |
| surface | #FFFFFF | Form and detail surface. |
| tint | #E8F5ED | Selected row or navigation treatment. Pair with deep green. |
| ink | #17251E | Main text. |
| ink-subtle | #526174 | Secondary labels across canvas and tint. |
| ink-muted | #64748B | Limited to suitable high-contrast pairings. |
| divider | #E2E8E5 | Decorative dividers and surface separation. |
| control-border | #84968B | Input and essential control boundary on white. |
| positive | #006633 on #E8F5ED | Approved, successful. |
| warning | #744400 on #FFF3D7 | Deadline or correction warning. |
| danger | #A12622 on #FDEEEB | Rejected, cancelled and destructive actions. |
| neutral | #526174 on #F6F8F7 | Draft or inactive. |

WCAG sRGB pair checks rounded to two decimals. White on #008C45 is 4.34:1, so use deep green for primary button fills. White on #006633 is 7.12:1. Navy on white is 12.19:1. #64748B passes 4.76:1 on white and about 4.46:1 on canvas, so use #526174 for ordinary muted labels on canvas and tint. The decorative border is about 1.24:1 on white. Use the stronger input border for control boundaries (3.13:1 on white). Verify 4.5:1 normal text, 3:1 large text and essential control/graphic indicators against their adjacent color in each state. Keep focus rings 2 px plus offset.

## Type, spacing and behavior

- Font system stack using system UI and a Malayalam-capable fallback, with Noto Sans Malayalam where bundled or approved for browser delivery. Preserve the original licensed ReportLab font assets and shaping pipeline. Avoid external font requests by default. Weights 400, 500, 600 and 700.
- Type scale uses 12/18 metadata, 14/20 labels and compact data, 16/24 form and body text, 20/28 section headings, 24/32 mobile page title and 28/36 desktop page title. Allow Malayalam extra vertical growth and wrapping.
- Spacing in px uses 4, 8, 12, 16, 20, 24, 32 and 40. Corners 6 for controls, 10 for panels, 14 for dialogs. Reserve full pills for true status indicators. Use a one-pixel divider, a minimal raised panel shadow and a stronger overlay shadow as required.
- Lucide icons 18–20 in controls, 20–24 in navigation. Provide text or accessible name. Interactive hit areas at least 44×44 px on touch. Controls 44 px default, 48 px mobile primary action. List rows grow to wrap.
- Breakpoints use base 320–599, 600–1023 tablet and 1024+ desktop. Keep layouts fluid, support 200% zoom, mobile text resize and browser focus/scroll. Use reduced-motion preferences, focus-visible, screen-reader labels and ARIA live for asynchronous changes. Keyboard dismissal, focus return and modal focus containment are required.
- Wire disabled, hover, pressed, focus, invalid, loading and successful states consistently. Reserve status text and icon plus color. Preserve unsaved-state and duplicate-write guards. Toasts supplement inline messages and field errors.

## Component contracts

| Component | Spec |
|---|---|
| Button / IconButton | Primary, secondary, text and destructive. Keep label available while busy, neutralize duplicate actions and use a 44 px target. |
| Input / Textarea | Visible label, hint when necessary, value, required semantics and associated inline error. Clear button when appropriate. Native HTML inputs where practical. |
| Select / Search / Dates | Use native small selects and dates on mobile. Searchable chooser only for bounded active Wing/large organization lists. Keep search debounce and abort semantics. |
| Checkboxes / radios / form sections | Real controls with connected legend. Conditional fields follow controlling input. Read-only inherited summary uses labeled values. |
| Card / Statistics | One clear purpose and optional action. Use a flat summary grid for linked KPIs and data context. |
| Table / Mobile record card | Header association and opt-in sorting. Mobile presents primary label, status, date and action in a record card. Use readable chart/table fallback. |
| Status indicator | Fixed words for workflow, paired with tone and optional icon. Avoid decorating every list row. |
| Tabs / Filter bar / Pagination | Accessible tab/link patterns. Query-backed state for meaningful filters, clear chips and result count. Keep current results visible during updates. |
| Dialog / Drawer / Bottom sheet | Shared focus and dismissal primitives. Desktop confirmation stays small, use bottom sheet for scoped actions or filters on mobile. Allow virtual-keyboard scrolling. |
| Confirmation | Name the action and affected record. Show consequences, require reason where applicable, one confirm at irreversible step. |
| Toast | Brief success or non-blocking error, with accessible status. Place above bottom navigation and safe areas. |
| Skeleton / Empty / Error / Access denied | Reserve layout, identify affected content, provide specific next action or retry. Use denial without sensitive object details. |
| Uploader / Gallery | Native choose/photo capture, progress, per-file retry and removal when authorized. Thumbnail row and accessible fullscreen viewer. Request private bytes only through authorized paths. |
| Charts | Bar and line where useful, axis labels, date scope, zero/negative baseline and accessible table. Avoid decorative progress metrics. |

M4 owns shared primitives and light tokens, M5 owns shell consumers. Remove theme boot and appearance controls with the SW and Vercel dependency review in M11. Existing patterns use AppShell.jsx, components/ui.jsx, overlays.jsx, presentation.jsx, Toast.jsx, styles.css and tokens.css. Keep routing and security guards separate from visual primitives.
