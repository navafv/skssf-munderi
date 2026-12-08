# M12 runtime verification handoff

**Status** · Pending. M11 performed static source review. Run application and release checks in M12 with authorized isolated environments. Use managed test accounts and sanitized or disposable data. Record evidence, versions, roles, and outcomes. Resolve release blockers before any cutover.

## P0 · Data, authorization and write integrity

- [ ] Initialize a fresh direct PostgreSQL connection and apply the complete migration graph from an empty database. Inspect constraints, indexes, immutable revision and ledger guards, and seeds against application expectations.
- [ ] Rehearse the upgrade from an approved representative PostgreSQL backup. Back up and restore private media alongside the database. Verify row counts, organization ownership, recipient snapshots, revision histories and point totals. Confirm deliberately ambiguous records remain Unassigned and document any remaining reporting-year exceptions.
- [ ] Verify organization transfer and historical Unit-parent attribution, previous reporting cohorts and explicit historical limitations. Reconcile assigned events, finalized submissions, awarded points and all reversal relationships against baseline totals.
- [ ] Verify sign-in, current and temporary passwords, provisioning, role gates, CSRF, session cookies, proxy origin, revocation, logout, expired session recovery, browser Back and Forward and BFCache. Sign in separately as Zone, Cluster and Unit. Verify forbidden routes, object IDs, scopes, links and files are denied.
- [ ] Create, edit, schedule, publish, close, cancel and archive Zone events. Exercise all, selected and both recipient types, explicit recipient changes, assignment eligibility, audience narrowing and expansion, stale signed previews and deadlines. Confirm visibility for eligible and excluded Cluster and Unit sessions.
- [ ] Exercise new local and assigned activities with photos and PDFs, unsaved-change prompts, upload cancellation, partial failure and retry. Finalize with signed previews. Check expired/stale tokens, missing or oversize evidence, correction evidence isolation, concurrent editing and immutable finalized revisions. Verify authorization for thumbnails, full-size media and documents in each role.
- [ ] Exercise Zone reviews, corrections, resubmission, approvals, rejections and concurrent reviews. Confirm exact awards and one authoritative outcome under concurrent writes. Verify immutable points history after approvals and allowed approval reversals.
- [ ] Post and reverse manual adjustments under retained rules. Exercise positive and negative decimals, existing request keys, stale previews, ambiguous responses and concurrent attempts. Verify a single posting and compensating entry as applicable and prevent repeated reversal.
- [ ] Publish, schedule and archive announcements. Verify draft version and signed audience checks, selected recipients, approved expansion, attachment replacement and eventual visibility. Test per-account notifications, reminder scheduling/deduplication, stale links and silence for unauthorized recipients.

## P1 · Retained features and user experience

- [ ] Walk all 44 direct route patterns and branch variants using the M11 consistency matrix. Validate seven redirects, route fallback, role-specific navigation, organization actions and authorized deep links. Include the account, Wing, reporting configuration and audit workspaces.
- [ ] Compare Zone and local event, activity, ledger, reporting-year, calendar and historical leaderboard results to source fixtures. Verify ties, zero/negative balances, local ownership, historical eligibility and Unassigned records.
- [ ] Exercise all 18 Zone report views and 10 authorized local views across six report families. Match preview filters, totals and rows to PDF and XLSX exports. Check dates and timezone, the 2,000-row cap, audit entries, download authorization, spreadsheet sanitization, Malayalam shaping, visual rendering and text extraction.
- [ ] Exercise 320, 360, 375, 390, 414, 480, 600, 768, 820, 1024, 1280, 1440 and 1920 px at relevant layouts on Chromium, Firefox and Safari. Include orientation, zoom and enlarged text, long Malayalam names, empty data and fault states. Record horizontal page versus table scrolling and breakpoint transitions.
- [ ] On phones and tablets exercise native pickers, mobile keyboards, scrolling, sheet and alert focus, safe areas, sticky actions and short landscape viewports. Check that position and list filters resume through detail, calendar, editor and notification navigation.
- [ ] With keyboard and representative screen readers, exercise named fields, errors and status updates, keyboard table scrolling, tab order, visible/unobscured focus, route changes, menu dismissal, modal trapping/restoration, reduced motion and contrast.

## P2 · Installed application and staged release

- [ ] Exercise installation and launch on eligible Chrome/Android and Safari/iOS. Verify icon, theme, orientation and safe areas, offline fallback, same-address retry, update prompt, dirty-form protection and recovery after reconnection. Verify the development install integration stays inactive.
- [ ] Inspect service-worker cache entries across sessions, installations, offline access, update, and sign-out. Confirm the public offline allowlist only. Request protected API data, photos, attachments and reports and confirm network-only access. Check stale shell cache retirement.
- [ ] Validate Render start, storage mount and restart behavior, Vercel rewrites and response headers, Neon pooled runtime and direct migration URLs, health checks, cron timezone and reminders, font assets, dependency reproducibility, environment settings and backups. Confirm rollback of application release and database/media restoration on the authorized staging setup before final release.
- [ ] Build the minimal M12 deployment ZIP after runtime issues are resolved, preserving required hosting configuration, locks, migrations, private-media handling and licenses. Keep verification records outside the deployment package.
