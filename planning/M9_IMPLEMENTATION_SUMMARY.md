# Phase M9 implementation summary

M9 adds Points overview, Transactions, Rankings and Performance tabs to the M5 workspace. The 52 registered route patterns, 44 direct content destinations and 57 API paths remain. Existing activity award, ledger, dashboard, event, ranking and organization performance links keep their destinations.

## Ledger and decisions

- Zone and local users share a ledger layout. The overview reads full-scope backend aggregates for net points, awards, additions, deductions and reversals. The transaction directory uses server filters, debounced search and pagination, with a compact desktop table and mobile record layout. Decimal strings retain their precision, and signed amounts use a visible sign as well as colour.
- Transaction details show historical attribution, reasons, activity and original links, and Zone actor details when provided. The ledger exposes reversed status and the reversal's original transaction reference. The reverse-link ID on an original is unavailable in the response.
- Zone can post an addition or deduction from the ledger or an organization performance page. Context supplies the known organization. Linked activities supply their saved classification. Related adjustments can start from an original transaction. Standalone adjustments require a year and can select a Wing.
- Adjustment and reversal previews use existing endpoints. The confirmation sheet shows the server's signed amount and all-years balance, with no client balance calculation. Request keys are reused for the same request. A conflict returns to the editor with the reason and amount intact. Recovery after an unconfirmed commit checks the original request key through the preview endpoint. Posting still requires explicit confirmation.

## Rankings and performance

- One leaderboard displays the server's separate Cluster and Unit populations. Leading ranks get restrained emphasis in the table, including all ties displayed across pages. Local rows identify the signed-in organization. A separate standing appears only when its row is outside the displayed page. The server controls rank, sort, search and pagination.
- Current eligibility and historical creation cohorts keep their distinct definitions, including cutoff and unavailable past eligibility. Unassigned reporting years remain selectable. Performance retains scoped approvals, participation, points, current and historical rank where supplied, Unit parent attribution, comparison, and selectable shared charts. Unit attribution views stay separate from Cluster competition totals.
- Static verification covered JSX, imports, route gates, existing API fields, signed-preview payloads, style tokens and the archive. Backend source, migrations, deployment and PWA configuration, lockfile and licensed fonts match M8. Browser, device, concurrent transaction, uncertainty recovery and historical ranking acceptance remain pending.
- M10 can use the same ledger scopes, ranking dimensions and transaction links for the reports redesign. Points and ranking calculation contracts are in place.

