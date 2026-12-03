# Portal operations and recovery

Use the paths in the [deployment guide](production-deployment.md). Run privileged operations in a private administrative terminal. Install and activate cron after staging acceptance. The host cron timezone controls job start times. Reminder eligibility and reporting dates use the configured Zone timezone.

## Scheduled jobs and uploads

| Job | Schedule | Purpose |
| --- | --- | --- |
| reminders | Hourly at minute 15 | Process eligible reminders with the existing idempotency rules |
| sessions | Daily at 03:21 | Clear expired Django sessions |
| backup | Daily at 03:35 | Capture the database, uploads and configuration in a quiet window |

The system and jobs share a filesystem lock. Reminder and session jobs defer during maintenance or another operation. Monitor journalctl -t skssf-jobs and journalctl -t skssf-backup. Verify that the latest backup timestamp and checksum file exist and that retained storage has sufficient space.

For a read-only upload inspection, an operator can run sudo -u skssf /usr/local/libexec/skssf/job.sh inspect-orphans. It uses the existing pruning command's default dry run. Review the listed storage keys privately. For intentional deletion, take a verified backup and keep the portal and other writers stopped in maintenance, then invoke prune_activity_uploads --apply using the production management command wrapper in the deployment guide. Leave destructive cleanup out of cron.

## Back up

Run sudo /usr/local/libexec/skssf/backup.sh for a manual backup. Use --for-update to leave the service stopped and the maintenance marker set after a verified capture. A regular backup pauses requests briefly and restarts the service if it was running. Adjust the schedule to a quiet window and keep ad hoc database or media writers stopped for the whole capture.

A backup under /var/backups/skssf/skssf-UTC_TIMESTAMP contains a compressed PostgreSQL custom dump, a compressed archive of both upload roots, a compressed configuration archive, a release identifier and SHA256SUMS. The script uses PostgreSQL peer authentication through its local socket. Required configuration and complete archives have restricted modes. The script checks the dump directory and decodes the dump, verifies compression, archive readability and checksums, then moves the backup into place atomically. Retention runs after this step and defaults to 14 days. A usable database restoration still requires a restore rehearsal.

Retain the exact source release and resolved dependencies separately, keyed by the release identifier. Keep backups outside the web root. Maintain an encrypted off-server copy on a separate machine or removable drive when possible. Encrypt the entire backup to the operator's recovery public key before transfer, restrict the encrypted destination, and store the decryption key separately. Backups contain database data, private evidence and the Django and PostgreSQL credentials. Never attach a configuration archive or cleartext backup to support requests.

If a backup fails, read the journal and confirm whether the service and maintenance marker were restored. Resolve storage, service or lock errors before retrying. A completed archive with an error during later maintenance still needs checksum verification. Inspect stale .incomplete directories only with the job lock held. Keep the last known good archive.

## Restore into a fresh installation

**Destructive restore warning.** Replacing or dropping an existing PostgreSQL database or upload tree can permanently discard all changes since the backup. Keep the original database and upload roots intact until a separate restored installation passes verification. Take a new backup of any live state before a deliberate cutover. Require operator authorization and an agreed recovery point before replacing live data.

1. Prepare an isolated replacement host using the same Ubuntu and PostgreSQL major versions or a supported newer target. Keep outbound exposure, portal traffic and cron disabled. Recreate the restricted skssf database role and a new empty database following the deployment guide. Use a recovery database name such as skssf_restore when rehearsing. Keep an unrelated running application from using the restored host's upload folders or maintenance jobs.
2. Verify checksums as root with sha256sum -c SHA256SUMS from the selected backup directory. Inspect backup.info, the dump table of contents via pg_restore --list, and both tar listings. Restore only trusted portal backups. Extract within dedicated empty staging directories. Confirm media paths begin with media/ or private-media/ and files and directories have no links or unexpected special files. Extract with tar --no-same-owner --no-same-permissions into staging.
3. Restore the custom dump into the empty database as skssf via peer authentication. Replace the sample database and archive path. Run from a private root shell so input redirection can read the restricted file. A restore failure inside the transaction leaves the new database available for diagnosis.

   ~~~sh
   sudo -u skssf pg_restore --no-password --host=/var/run/postgresql --port=5432 \
     --username=skssf --dbname=skssf_restore --no-owner --no-privileges \
     --exit-on-error --single-transaction < /var/backups/skssf/SELECTED_BACKUP/database.dump
   ~~~

4. Install the verified media trees into the replacement host's empty shared locations. Keep originals until verification completes. Set owner skssf:skssf, directory mode 0700 and file mode 0600. Keep uploads outside Nginx roots. Restore portal.env via a private staging directory using mode 0640 and owner root:skssf. Reconcile hostname, database name, new database password, and media paths. Use a fresh secret key before public cutover to require new sessions; do not keep a compromised key as a fallback. Update maintenance.conf to match. Recover service, Nginx and cron files from trusted templates or the archived copies. Reissue TLS for the final DNS name, or securely restore existing certificate materials separately if supported by the operator.
5. Stage the identified app release and its compatible dependencies. Apply pending migrations only following a review and a fresh backup of the target, then collect static and activate the release. Start systemd while public traffic and cron remain paused. Check counts in the Zone, Cluster and Unit directories; verify access boundaries, historical committee and activity records, review revisions, archived evidence downloads, and signed points ledger totals and reversals. Compare reports with the UI and check Malayalam exports against the fixture. Sample both historical and current files.
6. After sign-off, switch DNS as needed, confirm HTTPS and production host settings, open the portal and check login again. Re-enable scheduled jobs only on the intended primary VPS. Run a new verified backup after cutover. Retain the original service’s data separately until the recovery window closes.

## Update the application

1. Review new dependencies, migration order and reversibility, environment changes, static changes and deployment templates. Test the matching release and planned rollback on a restored staging copy. Stage a new immutable release directory, install its dependencies there, build React and collect Django static. Leave the live current link unchanged. Use the same systemd environment and shared media layout when producing static files. Record the current release ID and verify available space.
2. Pause operator jobs and take sudo /usr/local/libexec/skssf/backup.sh --for-update. Verify its output, completed archive and checksums. With maintenance on and the service stopped, run migrate --plan, then migrate --noinput using the **new release** management wrapper and production env. Capture the applied migration list. Install approved changes to the stable Nginx, service or cron templates, and reload relevant daemons if their configuration changed.
3. Run sudo /usr/local/libexec/skssf/switch-release.sh NEW_RELEASE_ID. It validates and copies hashed frontend chunks to the root-owned asset pool and atomically replaces current. Start skssf-portal.service. Check the direct loopback liveness endpoint, production schema and expected static targets while the maintenance marker still protects public routes. Remove the marker, verify HTTPS and a database-backed login view, then verify uploads, reports, a pwa update prompt and a representative workflow for each role.
4. Preserve the previous release directories and hashed chunks through the rollback and installed-client update window. Do not copy chunks over files with an existing hash. Clients can use the portal's update prompt after saving work; index.html and sw.js are served with revalidation or no-store. Keep the versioned asset pool separate from private uploads.

## Roll back a failed release

- If the previous code is confirmed compatible with the database schema and data now present, enable the marker, stop the service, and switch to the preceding retained release with switch-release.sh. Restore any incompatible Nginx, systemd or cron configuration changes and start the service. Verify health and database-backed access before opening traffic. The shared uploads and database stay in place.
- If schema or migrated data is incompatible, keep maintenance on. Prefer a tested forward repair or choose a deliberate recovery point. Inspect migration operations and rehearse any supported reversal on a restored copy first. Never assume a migration can be reversed. In particular, preserve the historical activity revisions, append-only audit and points records. If restoring instead, use the pre-update dump and **its matching uploads/configuration** on a fresh target. A backup rollback discards post-backup writes from the restored system, so preserve current state and agree how to reconcile them before cutover.
- If an update or rollback stops midway, keep the marker and inspect the journal, release symlink, installed migrations and backup contents before changing anything further.

PostgreSQL command references are available for [pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html) and [pg_restore](https://www.postgresql.org/docs/current/app-pgrestore.html).
