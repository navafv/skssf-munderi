# Deployment on Render, Vercel and Neon

The frontend uses the Vercel origin for Django session authentication, private downloads, and exports. Render runs Django and Gunicorn. Neon stores the PostgreSQL database. Cloudinary stores new images. Upgrades retain the existing historical media archive. Complete the staging smoke checks before inviting users.

## Neon and migration

Create a PostgreSQL database and branch in Neon. Use its TLS pooled URL for normal traffic and the direct URL for migrations. Keep both URLs private and confirm they point to the same database and branch. Preserve Neon's SSL and channel-binding parameters.

Configure the Render pre-deploy command in `render.yaml`. It checks for `MIGRATION_DATABASE_URL` and runs `manage.py migrate --noinput` once against the direct connection. Start Gunicorn only after migration succeeds. For an existing installation, rehearse the exact upgrade on an isolated database and media restore. Compare report and ledger totals, historical organization attribution, attachment keys and records that remain Unassigned. The simplification migrates verified historical annual windows and preserves ambiguous history without assigning a year.

## Render backend

Import the Blueprint. Use `backend` as the service root. The build installs requirements and collects static files. The start command loads `gunicorn.conf.py` and binds to Render's `PORT`. The health check uses `/api/health/`. This is a process probe. Monitor database connectivity separately.

| Variable | Purpose |
|---|---|
| `DJANGO_ENV` | `production` |
| `PYTHON_VERSION` | `3.12.16` |
| `DJANGO_SECRET_KEY` | A strong private key of at least 50 characters. Keep it stable across deploys. |
| `DATABASE_URL` | Pooled Neon URL for web and reminder workloads. |
| `MIGRATION_DATABASE_URL` | Direct Neon URL for migrations and one-time provisioning. |
| `DJANGO_ALLOWED_HOSTS` | Exact Vercel hostname and other approved hosts, comma-separated. The Render-provided Web Service hostname is also included. |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | Exact HTTPS Vercel origin and other approved origins without trailing slashes. |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary product environment name. |
| `CLOUDINARY_API_KEY` | Cloudinary server API key. |
| `CLOUDINARY_API_SECRET` | Cloudinary server API secret. |
| `CLOUDINARY_MEDIA_PREFIX` | Defaults to `skssf-munderi`. Use a different prefix for development or staging and keep the production value stable. |
| `DJANGO_ZONE_TIMEZONE` | Optional. Defaults to `Asia/Kolkata`. |

### Cloudinary and existing media

Keep Cloudinary credentials in Render or the local backend environment. New PNG originals and thumbnails use Cloudinary's authenticated delivery type. Django retrieves them server-side after the existing account and record authorization checks and streams them through the original same-origin private URLs. PDF and Excel report exports still run in Django.

For an upgrade, keep a backed-up copy of the existing private media tree and retain the mounted disk with its existing keys. The default historical path on Render is `/var/data/private-media`. Set `DJANGO_PRIVATE_MEDIA_ROOT` to the existing directory if it differs. The app only reads legacy files. Historical documents and finalized revisions remain accessible to authorized users. The application requires no migration for this change. The Blueprint keeps a persistent disk for upgrades. Omit the disk section before creating a fresh service with no historical uploads. Check plan and storage costs for Cloudinary, the Render disk and the reminder job.

Activity uploads and correction submissions allow up to three photos, subject to any lower saved limit. An older draft with extra photos must be reduced before submission. A correction can remove photos from its own draft while the original revision retains them. New document uploads are disabled.

After the first migration, run the following in a private shell for a new database:

```sh
DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py provision_zone --name "SKSSF Munderi Zone"
DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py provision_zone_admin --initial --username YOUR_ADMIN_USERNAME
```

Keep the temporary password private and replace it at sign-in. For an existing provisioned database, retain its accounts. Configure a separate Render Cron Job that installs `backend/requirements.txt` and executes `python manage.py process_portal_reminders` from `backend` on an hourly schedule such as `15 * * * *` UTC. Use the same runtime, secret and runtime database connection. The job requires database access and does not use the media disk.

## Vercel frontend

Import the same repository with `frontend` as the root. Use the Vite preset, existing lockfile, and `npm ci` and `npm run build`. Define `RENDER_BACKEND_ORIGIN` as the Render HTTPS origin without a path or trailing slash. Keep Django credentials in Render. Configure Django's trusted hosts and origins to match the Vercel deployment.

`frontend/vercel.json` routes API, admin and Django static URLs before SPA fallback. Private media and report requests use authorized API paths. The SPA route and service-worker responses have separate cache rules. Keep the browser on the Vercel origin to validate session, Secure cookies and CSRF.

## Backup and rollback

Pause writes and reminders before a schema cutover. Keep a versioned copy of the previous code and configuration. Take a coordinated database and media backup, including the legacy tree and the Cloudinary authenticated images, thumbnails and public IDs. Verify restore with the same cloud name and prefix. A pre-Cloudinary release cannot read new Cloudinary keys, so freeze uploads during the cutover and retain the matching database snapshot for rollback. Verify restoration and historical reports on staging. The forward simplification manages legacy storage and historical rows, so code rollback alone cannot reverse a schema migration. Use the matched database and media snapshots if rollback requires earlier data.

## Staging smoke checks

1. Verify Render startup, mount, direct Neon migration, Vercel proxy response and deep links. Confirm unknown API paths receive API error responses and raw media paths are rejected.
2. Sign in with each role through Vercel. Check cookie flags, session restoration, temporary password change, sign-out, and rejection of missing CSRF or cross-organization access.
3. Upload a supported image near the file limit, verify access by the intended recipient, confirm unauthenticated delivery is denied, and download it again after restart. Check authorized reads of historical files on an upgraded installation. Download large PDF and XLSX reports and check types, sizes and private cache headers.
4. Observe the scheduled reminder job and repeat it to confirm deduplication. Check installed PWA startup, service-worker updates, offline retry and private-cache exclusion.
5. Confirm the restoration procedure, monitoring and a controlled rollback before release.

The final audit records isolated runtime results. Cloudinary upload and delivery, cloud proxy behavior, Neon TLS connectivity, legacy Render disk durability, reminder scheduling and physical-device installation require staged acceptance.
