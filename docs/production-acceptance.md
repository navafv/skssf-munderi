# Production acceptance checklist

The deployment templates, application integration and archive were reviewed as source. No checklist item below has been verified at runtime. Use a disposable staging VPS and test records before opening production traffic. Record results, release ID and recovery point.

## Infrastructure and bootstrap

- [ ] Resolve A and any AAAA records. Confirm exact HTTPS hostname, valid TLS, HTTP redirect, certbot renewal dry run and that ports 5432/8000 are inaccessible from other hosts. Verify Nginx syntax, systemd startup/restart with a restricted user and journald status.
- [ ] Install Python 3.12 and Node LTS dependencies, build frontend, run the Django deployment check, review the complete migration plan, apply migrations, collect static, and verify liveness and a signed-in database view. Test an upgrade on a restored database as well as initial setup on an empty one.
- [ ] Provision Zone twice with the same code and verify it stays singular with settings intact. Create the first Zone admin in a private terminal and verify a second initial request changes neither account nor credential. Sign in and replace the temporary password.
- [ ] Verify Secure/HTTP-only session cookie, Secure CSRF cookie, login failure rate limits, CSRF rejection, forced password change, password reset, logout, expiry and revocation on suspension. Verify login/account responses, browser storage and logs omit passwords and session tokens. Test the last active Zone administrator safeguard and account activation.

## Isolation and workflows

- [ ] Sign in as Zone, two distinct Clusters and Units under each. Exercise direct URLs and altered identifiers for accounts, organizations, committees, activities, events, reports and media. Verify Cluster-to-Unit isolation, and that Unit access stops when its parent is suspended or archived.
- [ ] Create and edit organizations, reassign a Unit and verify historical attribution. Create a committee term, member and designation, then transition and verify historical records and protected photos.
- [ ] Verify event publication, preview, scheduled visibility, targeting, assignment withdrawal/addition and deadline extensions. Check that policy changes after publication leave snapshots intact.
- [ ] Save and finalize assigned and independent drafts, test invalid and late submissions and private photos/PDFs, and revisit immutable finalized evidence. Request corrections, resubmit and compare both revisions and their media.
- [ ] Review, approve, reject and reverse test submissions. Simulate concurrent finalization, publication, approval and adjustment requests from separate authenticated clients. Verify one logical finalization, no duplicate recipients or awards, atomic state and ledger updates, and immutable history.
- [ ] Post positive and negative manual adjustments and reverse one. Reconcile signed statements against event and organization analytics and leaderboard totals for identical scopes. Check tied ranks, zero/negative balances, search/pagination, separate roles and historical Unit attribution.
- [ ] Exercise notification read state, event and review delivery, reminders idempotency and withdrawal/deadline eligibility. Check announcement audience and scheduling and that each calendar shows only authorized entries in the configured timezone.
- [ ] Verify Zone and local report scopes, export audit entries, row-limit handling, precise numeric cells, XLSX formula-injection handling and protected URLs. Check Malayalam PDF conjuncts, chillu letters, combining signs, mixed text, multiple table pages with repeated headers, visual wrapping and selectable/extracted Unicode with the [fixture](malayalam-pdf-verification.md).

## Browser and recovery

- [ ] Check small mobile screens, tables, keyboard focus, dialogs, unsaved forms and permission/expired-session states. Verify lazy pages, search, large reports and notification polling under modest concurrent use. Record latency and worker memory before selecting VPS settings.
- [ ] Confirm versioned chunks, manifest, icons, service worker and HTTPS installation on supported mobile and desktop browsers. Update from an older open tab, complete the update prompt and check lazy route assets. Test offline fallback and Cache Storage across logout and account switching. Confirm exclusion of API responses, session secrets, uploads, private media and exports.
- [ ] Check forwarded-header spoofing is ineffective through Nginx. Check missing API and media URLs do not serve the SPA, forbidden source/config paths are private, protected responses use private/no-store, and production failures omit stack traces.
- [ ] Take a backup and verify checksums, successful restart and permissions. Rehearse restoration on an isolated host with the matching media and environment. Compare organizations, evidence, revision history, ledger totals and rendered reports before re-enabling reminders and backups.
- [ ] Rehearse the update and compatible code rollback with retained assets. For a schema mismatch, rehearse recovery from the paired backup on a fresh target. Verify failed backups preserve the last usable backup.
