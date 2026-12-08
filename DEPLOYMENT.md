# Deployment on Render, Vercel and Neon

The frontend uses the Vercel origin for Django session authentication, private downloads, and exports. Render runs Django and Gunicorn. Neon stores the PostgreSQL database. Render's persistent disk holds uploaded media. Complete the staging smoke checks before inviting users.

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
| `DJANGO_ZONE_TIMEZONE` | Optional. Defaults to `Asia/Kolkata`. |

Attach a writable disk at `/var/data`. The default roots are `/var/data/media` and `/var/data/private-media`. The Gunicorn startup guard requires the actual mount. The Blueprint uses a paid Web Service with disk storage. Check the service plan, media capacity and scheduling charges before creating resources.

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

Pause writes and reminders before a schema cutover. Keep a versioned copy of the previous code and configuration. Take a coordinated database and private-media backup, including legacy upload keys and both disk roots. Verify restoration and historical reports on staging. The forward simplification manages legacy storage and historical rows, so code rollback alone cannot reverse a schema migration. Use the matched database and media snapshots if rollback requires earlier data.

## Staging smoke checks

1. Verify Render startup, mount, direct Neon migration, Vercel proxy response and deep links. Confirm unknown API paths receive API error responses and raw media paths are rejected.
2. Sign in with each role through Vercel. Check cookie flags, session restoration, temporary password change, sign-out, and rejection of missing CSRF or cross-organization access.
3. Upload a supported document near the file limit, verify access by the intended recipient, and download it again after restart. Download large PDF and XLSX reports and check types, sizes and private cache headers.
4. Observe the scheduled reminder job and repeat it to confirm deduplication. Check installed PWA startup, service-worker updates, offline retry and private-cache exclusion.
5. Confirm the restoration procedure, monitoring and a controlled rollback before release.

The final audit records isolated runtime results. Cloud proxy behavior, Neon TLS connectivity, Render disk durability, reminder scheduling and physical-device installation require staged acceptance.
