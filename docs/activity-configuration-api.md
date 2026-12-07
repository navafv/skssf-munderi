# Activity configuration choice APIs

## Zone configuration option families

`GET /api/activity-config/options/?families=terms,wings,categories` requires an eligible signed-in Zone account. Supply a single comma-separated parameter or omit it for all three families. The response contains only the selected keys. Duplicate family names yield a single result per family. A blank list, an empty or unsupported family, an overlong value, or a repeated parameter returns HTTP 400 with a `families` field error.

| Family | Record scope | Fields |
|---|---|---|
| `terms` | All committee terms, including historical terms | `id`, `name`, `start_date`, `end_date`, `status` |
| `wings` | Active wings | `id`, `name`, `code` |
| `categories` | Active event categories | `id`, `name`, `code` |

The endpoint keeps model ordering and returns classification data only. The former `eligibility` parameter returns a validation error pointing to the paginated event targeting endpoint. Event targeting uses `GET /api/events/eligible-organizations/` with `kind`, `search`, `page` and an optional Unit parent `cluster`. Announcements use `GET /api/office/announcements/targets/` with `kind`, `search` and `page`.

## Supported compatibility endpoint

`GET /api/activity-config/choices/` is an authenticated read-only endpoint for eligible Zone, Cluster and Unit accounts under `PortalAccess`. It supports integrations that need a generic classification catalog and the current default scoring and submission settings. These defaults describe configuration at request time. Event and activity records can retain their own frozen policy snapshots.

Optional `wing` and `category` query parameters are active record IDs used to resolve scoring. Malformed IDs return HTTP 400 and unavailable IDs return HTTP 404. Omit both to request general defaults. The endpoint returns the following fields.

| Key | Response |
|---|---|
| `wings`, `categories` | Active records with `id`, `name`, `code`, `color` |
| `reporting_periods` | Open periods with `id`, `name`, `term_id`, `period_type`, `start_date`, `end_date`. This compatibility catalog has no term-status filter. |
| `defaults.assigned`, `defaults.independent` | `scoring` and `submission` settings or null when no applicable active revision exists, plus `late_policy_applicable`. Scoring resolves wing, category and general defaults in that order. Submission requirements resolve by activity type. Independent requirements omit late-policy fields. |
| `eligibility_types`, `target_modes` | Targeting enums. No organization or recipient records are included. |

The current portal has no internal consumer for this endpoint. New event integrations should use `/api/events/options/` or `/api/events/assigned/options/` according to role. New activity integrations should use `/api/activities/options/` and, for local assigned-event selection, `/api/activities/event-options/`. These endpoints have their own role and workflow-specific fields. Preserve the compatibility endpoint until operators confirm external callers have migrated or have no dependency and approve retirement.
