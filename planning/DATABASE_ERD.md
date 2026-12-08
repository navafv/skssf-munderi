# Target entity relationships

The panels use the same entities where a relationship crosses workflows. The field catalogue and integrity rules are in TARGET_DATABASE_SCHEMA.md.

## Organization and reporting

```mermaid
erDiagram
  direction TB
  ZONE ||--o{ CLUSTER : governs
  CLUSTER ||--o{ UNIT : contains
  ZONE o|--o{ USER : owns_zone_account
  CLUSTER o|--o{ USER : owns_cluster_account
  UNIT o|--o{ USER : owns_unit_account
  REPORTING_YEAR ||--o{ EVENT : groups
  REPORTING_YEAR o|--o{ ACTIVITY : attributes
  REPORTING_YEAR ||--o{ POINTS_TRANSACTION : attributes
  WING o|--o{ EVENT : classifies
  WING o|--o{ ACTIVITY : classifies
  WING o|--o{ POINTS_TRANSACTION : classifies
```

User has exactly one owner matched to role. An Activity year can be unset while drafting. A null wing means General.

## Event and activity evidence

```mermaid
erDiagram
  direction TB
  EVENT ||--o{ EVENT_ASSIGNMENT : freezes
  EVENT ||--o{ EVENT_ASSET : contains
  CLUSTER o|--o{ EVENT_ASSIGNMENT : receives
  UNIT o|--o{ EVENT_ASSIGNMENT : receives
  CLUSTER o|--o{ ACTIVITY : owns
  UNIT o|--o{ ACTIVITY : owns
  EVENT_ASSIGNMENT o|--o| ACTIVITY : produces
  EVENT o|--o{ ACTIVITY : defines_logical_place
  ACTIVITY ||--o{ ACTIVITY_REVISION : tracks
  ACTIVITY o|--o| ACTIVITY_REVISION : current_final
  ACTIVITY_REVISION ||--o{ ACTIVITY_MEDIA : holds
  ACTIVITY_REVISION ||--o{ REVIEW : receives
  REVIEW o|--o| ACTIVITY_REVISION : requests_correction
```

Each assignment and activity has exactly one recipient or owner. Historical parent Cluster is a separate frozen association for Unit rows. Activity carries an internal event FK to preserve uniqueness across withdrawn and re-added assignments. A draft revision and any approved finalized versions can coexist.

## Ledger and communications

```mermaid
erDiagram
  direction TB
  CLUSTER o|--o{ POINTS_TRANSACTION : earns
  UNIT o|--o{ POINTS_TRANSACTION : earns
  ACTIVITY o|--o{ POINTS_TRANSACTION : relates
  EVENT o|--o{ POINTS_TRANSACTION : attributes
  REVIEW o|--o| POINTS_TRANSACTION : awards
  POINTS_TRANSACTION o|--o{ POINTS_TRANSACTION : original
  ACTIVITY ||--o| ACTIVE_AWARD : guards
  POINTS_TRANSACTION ||--o| ACTIVE_AWARD : tracks
  USER ||--o{ REVIEW : reviews
  USER ||--o{ POINTS_TRANSACTION : posts
```

The reversal uniqueness rule applies to reversal rows. Existing non-reversal original links can survive as legacy data. Each ledger row snapshots the recipient label and parent.

```mermaid
erDiagram
  direction TB
  USER ||--o{ ANNOUNCEMENT : authors
  ANNOUNCEMENT ||--o{ ANNOUNCEMENT_RECIPIENT : freezes
  ANNOUNCEMENT ||--o{ ANNOUNCEMENT_ASSET : contains
  CLUSTER o|--o{ ANNOUNCEMENT_RECIPIENT : receives
  UNIT o|--o{ ANNOUNCEMENT_RECIPIENT : receives
  USER ||--o{ NOTIFICATION : receives
  USER o|--o{ AUDIT_EVENT : acts_or_is_target
```

Announcement recipient owner is XOR. Notifications use checked resource type and ID pointers. Audit subjects use a stable type/ID/label. LoginAttempt is an independent hashed-bucket table. Zone holds essential settings.
