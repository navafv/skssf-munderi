# Phase M8 implementation summary

M8 redesigns local activities, assigned and independent draft editing, evidence, corrections, revisions, and Zone review. The M5 shell and all 52 registered route patterns, 44 direct content destinations, and 57 API paths remain. M6 status shortcuts, M7 event scoping, and notification deep links use their existing URLs.

## Activities and submission

- My Activities and Zone Activity Review use one paginated record directory, debounced search, status views, and collapsible mobile filters. Zone keeps event, organization, submission-date and timeliness filters. Compact cards use authorized cover thumbnails and saved workflow state. The list API omits awarded points and finalized review capabilities. Review details provide both without one request per list row.
- The shared editor keeps title, date, Wing where editable, report, optional fields and evidence together. Assigned entry points inherit event and classification and continue existing drafts. Correction editing uses the current correction draft, its requirements and deadline. Optional details and references remain supported.
- Evidence can be staged before the first save. The upload queue sends files sequentially after the versioned draft exists, updates progress per file, and preserves pending and failed selections. Only server-confirmed files move into the uploaded list. Replacement, captions, cover selection, static PDFs and private links keep their existing operations. A refresh loads the latest draft version while retaining locally changed fields and queued evidence.
- Final submission previews show the actual draft content, readiness and evidence. Initial submission sends the signed token and preview version. Resubmission uses the correction-specific signed token. Conflicts require a fresh preview. The backend keeps each finalized revision immutable.

## Review, integrity and handoff

- Zone uses server-provided transitions. Approval confirms the exact decimal award, including the event suggestion where present. Legacy awards and approval reversal use the existing signed decision previews. Corrections and rejections ask for reasons, with the applicable correction deadline field. Concurrent decisions preserve entered values and require explicit inspection and reconfirmation.
- Report details present original and corrected versions through on-demand revision reads, review remarks and transaction links. The optional gallery navigator opens one full image at a time. Existing and newly uploaded evidence are distinguished within the open correction editor. Archived or withdrawn assignments continue to rely on backend access and review rules.
- Static checks covered frontend imports and JSX, source-level request payloads, roles, routes, style tokens, and archive contents. Backend source, migrations, lockfile, hosting configuration, private-media/PWA routing, and licensed fonts match M7. Browser and device workflows, partial or uncertain uploads, version conflicts, signed previews and concurrent approval remain pending runtime verification.
- M9 can use the existing award and activity-ledger links. The current Points Management screens, point calculations and transaction APIs are unchanged.
