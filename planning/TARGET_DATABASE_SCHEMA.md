# Target database schema

Proposed baseline **21 models / 183 fields**. The field count includes primary keys, inherited Django User fields and two Django auth many-to-many declarations. It excludes implicit join models, inverse relations, framework tables, indexes and keys nested inside JSON. Decisions in USER_DECISIONS_REQUIRED.md may change this baseline.

Foreign keys are protected for business history unless the row is an explicitly mutable draft aggregate. Preserve nullable legacy actor references and account-scoped delivery behavior. Use UTC storage and the Zone timezone for presentation, date bounds and deadline conversion. JSON carries validated targeting, versioned evidence, identity snapshots and legacy data that cannot be losslessly projected. Use migrations to move evidence and preserve typed operational keys.

Current Django apps can remain import boundaries while consolidating removed applications. Schema and writers must switch together. Historical migration imports (including committees.storage) require a serialization shim until a tested future squash removes that dependency. The independent permission boundary remains the same for Cluster and Unit.

Event and Announcement JSON validation checks allowed target types, mode, duplicate IDs and bounded lists. Publish resolves current eligibility and freezes relational recipients in one transaction. Notification scope is checked again at display and link resolution. Legacy settings are evidence and compatibility inputs only.

## Zone

Singleton organization and essential settings.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| name | varchar(150) | Required | None | Organization display name. |
| singleton | bool | System | true | Singleton guard. |
| timezone | varchar(64) | System | Asia/Kolkata | Retain validated legacy timezone during upgrade. Keep out of routine settings. |

Unique true singleton with a check. Prevent deletion while referenced. Zone name edits are audited. Preserve prior public name and timezone in migration records.

## Cluster

Zone-managed cluster and role ownership target.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| zone | FK Zone | Required | Singleton Zone | Owner. |
| name | varchar(150) | Required | None | Display name. |
| code | slug(32) | Required pending D02 | None | Stable historical and operator lookup. |
| status | enum | Required | active | Active, suspended or archived. |
| created_at | timestamptz | System | now | Historical leaderboard creation cutoff and audit context. |

Unique code with existing case normalization. Index zone, status, name and ID for lists. Protect references. Restore to suspended. Invalidate affected Cluster and Unit sessions on suspension or archive.

## Unit

Zone-managed unit and role ownership target.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| cluster | FK Cluster | Required | None | Current parent. |
| name | varchar(150) | Required | None | Display name. |
| code | slug(32) | Required pending D02 | None | Stable historical and operator lookup. |
| status | enum | Required | active | Active, suspended or archived. |
| created_at | timestamptz | System | now | Historical leaderboard creation cutoff and audit context. |

Unique code normalized as today. Index cluster, status, name and ID. Moves lock and audit both parents. Preserve historical assignment and points parents. Effective access also requires active parent.

## User

Django account and exactly one role-matched owner.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| username | varchar(150) | Required | None | Normalized unique login identifier. |
| password | varchar(128) | System | None | Django credential hash. |
| first_name | varchar(150) | Optional | blank | Account display name component. |
| last_name | varchar(150) | Optional | blank | Account display name component. |
| email | email(254) | Optional | blank | Django account metadata. Hide from minimal form unless needed by the operator. |
| last_login | timestamptz | Optional | null | Django session bookkeeping. |
| date_joined | timestamptz | System | now | Django account history. |
| is_active | bool | System | true | Enable or suspend. |
| is_staff | bool | System | false | Restricted Django admin access if retained. |
| is_superuser | bool | System | false | Framework operator flag. Portal authorization remains role-scoped. |
| groups | M2M auth.Group | Optional | empty | Django compatibility. |
| user_permissions | M2M auth.Permission | Optional | empty | Django compatibility. |
| role | enum | Required | None | Zone, Cluster or Unit. |
| zone | FK Zone | Conditional | null | Zone owner iff Zone role. |
| cluster | FK Cluster | Conditional | null | Cluster owner iff Cluster role. |
| unit | FK Unit | Conditional | null | Unit owner iff Unit role. |
| must_change_password | bool | System | false | Temporary password gate. Set during provision or reset. |
| session_version | positive bigint | System | 0 | Revocation marker. |

Maintain Django auth identity, inherited fields and existing role/owner CHECK. Prevent removing the last active Zone admin under lock. Retire sessions on credential, ownership or effective access changes. Index role, activity, organization. Keep historical actor accounts or nullable legacy actor pointers where inherited.

## LoginAttempt

Persistent login throttle shared by workers.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| key | varchar(64) PK | System | None | Hashed throttle bucket. |
| window | timestamptz | System | None | Window start. |
| count | positive integer | System | 0 | Attempt counter. |

Keep indexed window and atomic counter update, trusted peer handling and account throttle. Reuse existing cleanup behavior.

## AuditEvent

Append-only administrative history.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| event | varchar(32) | Required | None | Action key. |
| actor | FK User | Optional | null | Action initiator. |
| target | FK User | Optional | null | Account subject for account actions. |
| subject_type | varchar(16) | Optional | blank | Typed scope for other actions. |
| subject_id | positive bigint | Optional | null | Historical subject ID. |
| subject_label | varchar(180) | Optional | blank | Historical display label. |
| details | JSONB | System | {} | Redacted action details, move/deadline impact and legacy trace. |
| created_at | timestamptz | System | now | Record time. |

Append-only database trigger. Retain actor/target semantics and guard user deletion. Index created_at and subject_type, subject_id, created_at. Preserve historical action namespace even after removal of UI categories.

## Wing

Primary activity classification. Null wing means General.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| name | varchar(150) | Required | None | Wing label. |
| status | enum | System | active | Active or retired. |

Case-insensitive uniqueness after duplicate check. Index status and name. Existing referenced wings can retire. Preserve old codes, names and labels in evidence archive as applicable. Keep historical categories in protected migration evidence.

## ReportingYear

Annual attribution and filters.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| label | varchar(40) | Required | None | Human-readable unique label. |
| starts_on | date | Required | None | Inclusive start in portal timezone. |
| ends_on | date | Required | None | Inclusive end in portal timezone. |

End ≥ start, non-overlap under database exclusion or serialized service and consistency validation, unique label, date range index. Derive the current year from today. Freeze boundaries once referenced. Resolve gaps and legacy attribution explicitly in D03.

## Event

Zone-created event definition and publication state.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| title | varchar(150) | Required | None | Title. |
| description | text | Required | None | Sanitized description. |
| wing | FK Wing | Optional | null | General when absent. |
| year | FK ReportingYear | Required | Derived from start date | Frozen on publication. |
| starts_at | timestamptz | Required | None | Event start. Date-only input may map to local start-of-day. |
| ends_at | timestamptz | Required | Derived from date for one day | Event end. |
| venue | varchar(180) | Optional | blank | Attendance location. |
| deadline_at | timestamptz | Required | None | First submission cutoff. |
| visible_at | timestamptz | Optional | null | Immediate or scheduled local visibility. |
| published_at | timestamptz | Optional | null | Internal commit time. |
| status | enum | System | draft | Draft, published, closed, cancelled or archived. |
| target | JSONB | Required | Both and all eligible | Draft target type/mode, selected IDs and draft schedule if used. Frozen roster is relational. |
| default_points | decimal(11,2) | Optional | null | Reviewer suggestion if D08 approved. Zero is explicit. |
| instagram_url | URL(2048) | Optional | blank | One new validated HTTPS Instagram link. |
| legacy_context | JSONB | Optional | null | Prior references, labels, dates, policies, timezone and event media context when needed. |

Constrain start/end/deadline ordering and state/visibility. CHECK default_points ≥ 0 when set. Keep separate publish and visibility timestamps. Lock Zone and event on publication or recipient updates. Index status, visible_at and start, year, wing. Reuse legacy snapshots for grandfathered published events, including late-window and submission gates.

## EventAssignment

Frozen event recipient, independent of live hierarchy changes.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| event | FK Event | Required | None | Owning event. |
| cluster | FK Cluster | Conditional | null | Exactly one recipient. |
| unit | FK Unit | Conditional | null | Exactly one recipient. |
| parent_cluster | FK Cluster | Conditional | null | As assigned for Units. Null allowed only for documented legacy unknown. |
| recipient_snapshot | JSONB | Required | None | Recipient name, code and parent label at assignment. |
| assigned_at | timestamptz | System | now | Assignment time. |
| withdrawn_at | timestamptz | Optional | null | Withdrawal marker. |

Conditional unique (event, cluster) and (event, unit) for live rows only. Keep withdrawn and re-added placement rows. Require withdrawal at or after assignment and an atomic reason-bearing audit. Cluster rows have no parent. Actor and withdrawal reason are committed in AuditEvent with assignment ID. Index event + withdrawn_at and owner + event. Published placements and historical attribution survive cancellation, closure and organization moves.

## EventAsset

Private event cover and compatible event documents.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| event | FK Event | Required | None | Owner. |
| kind | enum | Required | None | Cover, image or document. |
| file | storage key | Required | None | Validated original. |
| thumbnail | storage key | Optional | blank | Processed preview. |
| label | varchar(500) | Optional | blank | File name or caption. |
| zone_only | bool | System | false | Preserve legacy access restriction. |
| removed_at | timestamptz | Optional | null | Soft removal marker. |
| legacy_metadata | JSONB | Optional | null | Title, order and caption fidelity for retained legacy records. |

At most one live cover. Index event, removal state and ID. Validate lifecycle and authorization through event recipient rules. Keep prior private file restrictions. Physical deletion follows retention and reference checks.

## Activity

Logical record for workflow and stable ownership.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| cluster | FK Cluster | Conditional | null | Exactly one owner. |
| unit | FK Unit | Conditional | null | Exactly one owner. |
| parent_cluster | FK Cluster | Conditional | null | Historical parent. Null for Cluster or legacy unknown. |
| event | FK Event | Conditional | null | Internal event key for logical event–owner uniqueness across reassignments. |
| assignment | one-to-one EventAssignment | Optional | null | Historical submission placement for an assigned activity. |
| wing | FK Wing | Optional | null | Inherit assigned wing or independent choice. |
| year | FK ReportingYear | Conditional | null until date is supplied | Required at first submission. Assigned activities inherit event year. |
| status | enum | System | draft | Draft, submitted, in review, correction requested, resubmitted, approved or rejected using compatibility mapping. |
| updated_at | timestamptz | System | now on write | Draft recency and stable local queue ordering. |
| version | positive integer | System | 1 | Optimistic mutation guard. |
| current_revision | one-to-one ActivityRevision | Optional | null | Current finalized revision, null until first submission. |
| legacy_context | JSONB | Optional | null | Original classification and policy snapshots, missing historical attribution, stable reference aliases. |

Owner XOR, conditional unique event + Cluster or Unit and a unique assignment when set. Assigned requires both event and assignment. Validate matching owner and event under lock. A re-add may relink an authorized mutable draft. Preserve the original assignment for finalized evidence. Require a valid year for any finalized activity. Verify same-activity finalized revision pointer by trigger or equivalent database gate. Index owner/year/status and year/wing/status. Draft-only hard deletion. Activity type derives from event or assignment presence. Preserve first submitted time through revision one.

## ActivityRevision

One editable draft or immutable evidence for each submission.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| activity | FK Activity | Required | None | Owning logical activity. |
| number | positive integer | Required | 1 at start | Monotonic sequence within activity. |
| content | JSONB | Required | {} | Strict schema for title, date, report and optional Instagram, end date if approved or legacy evidence requires it. |
| submitted_at | timestamptz | Optional | null | Null for draft. Set atomically on finalization. |
| submitted_by | FK User | Optional | null | Required on new finalizations. Nullable for migrated unknown. |
| correction_request | FK Review | Conditional | null | Unique, required for revision numbers above one. |
| deadline_snapshot | timestamptz | Optional | null | Deadline used for first submission or correction. Null for independent without a deadline. |
| legacy_evidence | JSONB | Optional | null | Exact legacy content and decision context where mapping is lossy. |

Unique activity + number, at most one mutable draft per activity, correction request unique, state and pointer consistency via service plus database guard. Persist effective initial cutoff and actual time. Preserve explicit legacy lateness or grace evidence where date derivation differs. Freeze all fields and attached media at finalization.

## ActivityMedia

One private asset type for initial, correction and finalized revision media.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| revision | FK ActivityRevision | Required | None | Immutable or mutable owner by revision state. |
| kind | enum | Required | None | Photo or document. |
| file | storage key | Required | None | Validated private file. |
| thumbnail | storage key | Optional | blank | Processed preview. |
| label | varchar(500) | Optional | blank | Caption or display name. |
| size_bytes | positive integer | Required | None | Validated recorded upload size. |
| legacy_metadata | JSONB | Optional | null | Legacy title, caption, cover selection and order where needed. |

Size > 0, ordering by ID for new uploads, ownership CHECK via revision and authorization. Preserve shared-file references. Disallow update/delete once revision is final, including bulk writes. Only clean unreferenced bytes on commit.

## Review

Append-only actions by Zone reviewers.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| revision | FK ActivityRevision | Required | None | Final revision under decision. |
| actor | FK User | Required | None | Accountable reviewer. |
| action | enum | Required | None | Start, approve, reject, correction or reverse. Start can be internal for new records pending workflow review. |
| remarks | text | Conditional | blank | Required for corrections, rejection and reversal. |
| correction_deadline | timestamptz | Optional | null | Allowed on correction only. |
| created_at | timestamptz | System | now | Decision time. |
| legacy_context | JSONB | Optional | null | Prior private notes and scoring breakdown. Restrict visibility. |

Decision applies to current final revision and expected activity version. One correction per revision. Correction deadline may not bypass cancellation or recipient withdrawal. Index revision and descending time. Approved amount is stored in the ledger. Preserve existing start/reopen history.

## PointsTransaction

Append-only decimal ledger including adjustments and reversal links.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| reference | UUID | System | uuid4 | Stable external transaction identity. |
| request_key | UUID | Optional | null | Required for new adjustment or reversal retry. |
| request_fingerprint | varchar(64) | Optional | blank | Detect reused key with different payload. |
| cluster | FK Cluster | Conditional | null | XOR with unit. |
| unit | FK Unit | Conditional | null | XOR with cluster. |
| parent_cluster | FK Cluster | Conditional | null | Frozen parent for a Unit transaction, with legacy unknown/snapshot handling. |
| owner_snapshot | JSONB | Required | None | Original code/name and parent label. |
| activity | FK Activity | Optional | null | Related activity for awards and optional adjustments. |
| decision | FK Review | Conditional | null | Unique for approval award. Revision derives through decision. |
| event | FK Event | Optional | null | Attribution even when no activity is linked. |
| wing | FK Wing | Optional | null | Immutable reporting dimension. |
| year | FK ReportingYear | Required | Derived or explicitly selected | Immutable reporting year. Reversals inherit original. |
| kind | enum | Required | None | Award, add, deduct or reversal. |
| amount | decimal(11,2) | Required | None | Signed points. |
| reason | text | Required | None | Audit explanation. |
| actor | FK User | Required | None | Authorizing Zone account. |
| created_at | timestamptz | System | now | Transaction time. |
| original | FK self | Conditional | null | Required for reversals. Legacy links preserved. |
| legacy_context | JSONB | Optional | null | Legacy category/term/period, revision link where needed and frozen conversion trace. |

Unique reference, request key, decision and conditional one reversal per original. Sign and required-link checks. Exact inverse and matching immutable dimensions checked under lock. Preserve any legacy non-reversal original link. Index year+wing+each owner, each owner+created_at and event+year. Never recompute prior amounts.

## ActiveAward

Small internal uniqueness guard for the currently effective approval award.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| activity | FK Activity | Required | None | Unique current approved activity. |
| entry | FK PointsTransaction | Required | None | Unique active award entry. |

Maintain under the same transaction as review/ledger writes. Verify matching activity and award kind. Remove pointer on approval reversal while preserving each ledger entry. No public endpoint.

## Announcement

Versioned announcement and its scheduled visibility.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| title | varchar(150) | Required | None | Title. |
| message | text | Required | None | Sanitized message. |
| status | enum | System | draft | Draft, published or archived. |
| target | JSONB | Required | Both and all eligible | Validated draft audience selection and draft schedule if used. |
| published_at | timestamptz | Optional | null | Actual publication commit. |
| visible_at | timestamptz | Optional | null | Audience visibility time. |
| expires_at | timestamptz | Optional | null | Internal compatibility for legacy expiry. |
| version | positive integer | System | 1 | Concurrent editor guard. |
| author | FK User | Required | None | Zone author. |
| legacy_context | JSONB | Optional | null | Prior links and audience display metadata as needed. |

Publication state requires visible_at ≥ published_at. Index status, visible_at, expires_at. Freeze relational recipients on publication. Author and archive changes audited. Scope visibility by current account access and frozen recipient.

## AnnouncementRecipient

Frozen authorized organization audience.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| announcement | FK Announcement | Required | None | Owner. |
| cluster | FK Cluster | Conditional | null | Exactly one recipient. |
| unit | FK Unit | Conditional | null | Exactly one recipient. |
| recipient_snapshot | JSONB | Optional | null | Retain historical name, code and parent label. |

XOR recipient kind. Unique announcement and each recipient FK, with corresponding owner indexes. Do not infer Unit access from a Cluster recipient.

## AnnouncementAsset

Private announcement attachments, including compatible existing files.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| announcement | FK Announcement | Required | None | Owner. |
| file | storage key | Required | None | Validated private file. |
| label | varchar(120) | Optional | blank | Human-readable name. |
| thumbnail | storage key | Optional | blank | Legacy processed preview. |
| legacy_kind | varchar(8) | Optional | blank | Preserve existing image/document/cover type. |

Index announcement and ID. Validate one new attachment under lock when enabled. Preserve multiple validated existing attachments and their access rules. Restrict download to visible announcements and authorized audiences.

## Notification

Per-account and per-organization-scope delivery and read state.

| Field | Type | Presence | Default | Purpose |
|---|---|---|---|---|
| id | BigAuto / PK | System | Sequence | Stable identity. |
| account | FK User | Required | None | Recipient. |
| scope | varchar(32) | Required | None | Role and organization scope at delivery. |
| key | varchar(180) | Required | None | Deduplication key. |
| category | enum | Required | None | Event, activity, points, announcement or reminder. |
| title | varchar(180) | Required | None | Short display title. |
| message | varchar(500) | Required | None | Body. |
| resource | varchar(16) | Optional | blank | Typed target. |
| resource_id | positive bigint | Optional | null | Stable target ID. |
| created_at | timestamptz | System | now | Delivery time. |
| visible_at | timestamptz | System | now | First visible time. |
| expires_at | timestamptz | Optional | null | Expiry or invalidated reminder cutoff. |
| read_at | timestamptz | Optional | null | Read marker. |

Unique account, scope, key. Retain partial unread index and resource lookup. Require current scope and target access before showing sensitive notice or linking. Keep existing deadline-based expiry and cron deduplication. No ReminderRule table under provisional code-defined schedule.
