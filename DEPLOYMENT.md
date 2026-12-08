# Manual Render Web Service deployment

Extract this archive into a Git repository and connect it in Render under **New → Web Service**. Select **Python 3** and set **Root Directory** to `backend`. For an existing Render service, update its settings directly and retain any disk holding historical media.

| Dashboard field | Value |
| --- | --- |
| Build Command | `python -m pip install -r requirements.txt && python manage.py collectstatic --noinput` |
| Start Command | `gunicorn -c gunicorn.conf.py config.wsgi:application` |
| Health Check Path | `/api/health/` |

The existing Gunicorn config binds to Render's injected `PORT`. WhiteNoise serves collected static files under `/static/`. The health check confirms the HTTP process responds. Verify database connectivity by signing in.

## Environment

Set the values from `.env.render.example` in the Render dashboard.

| Variable | Value |
| --- | --- |
| `PYTHON_VERSION` | `3.12.16` |
| `DJANGO_ENV` | `production` |
| `DJANGO_SECRET_KEY` | Stable private key of at least 50 characters. Retain the existing key on upgrades. |
| `DJANGO_ALLOWED_HOSTS` | Comma-separated Vercel and Render hostnames and any approved custom hostnames. |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | Exact Vercel HTTPS origin and any other approved browser origins, with no trailing slash. |
| `DATABASE_URL` | Pooled TLS Neon URL for normal traffic. Preserve Neon's connection parameters. |
| `MIGRATION_DATABASE_URL` | Direct TLS Neon URL for the same branch and database. Set it where migrations run. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Server-side credentials for authenticated image storage and delivery. |

Keep the existing `CLOUDINARY_MEDIA_PREFIX` if it was customized. For historical uploads, keep the existing Render disk mounted at `/var/data` and preserve the old file keys under `/var/data/private-media`, or set `DJANGO_PRIVATE_MEDIA_ROOT` to the existing archive under that mount. A new service with no historical files can use Cloudinary without a disk.

For the existing Vercel frontend, set `RENDER_BACKEND_ORIGIN` to the Render HTTPS origin with no trailing slash. Use the Vercel URL for sign-in and normal use so API requests, downloads, session cookies and CSRF stay on the frontend origin.

## Migrations and provisioning

Before upgrading an existing installation, rehearse on an isolated copy and take coordinated backups of Neon data, Cloudinary assets and the legacy media tree. Use a maintenance window for schema changes that affect the running release.

For a paid Web Service, use this **Pre-Deploy Command**.

```sh
test -n "${MIGRATION_DATABASE_URL:-}" && DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py migrate --noinput
```

If pre-deploy is unavailable, run the same command once from the `backend` directory in a trusted operator environment before deploying. Use the matching source revision, installed backend requirements and exported deployment variables. In this case the direct URL can stay in the operator environment. Keep migrations separate from the build and Gunicorn startup.

For an empty database only, provision the Zone and initial administrator from the same environment after migration.

```sh
DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py provision_zone --name "SKSSF Munderi Zone"
DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py provision_zone_admin --initial --username YOUR_ADMIN_USERNAME
```

Keep the temporary password private and rotate it at sign-in. After deploying, verify the health route, Vercel sign-in, an authorized Cloudinary image read, a historical file read where applicable, and PDF/Excel report downloads.

## Separate reminder schedule

Create a separate **Render Cron Job** from the same repository with the Python runtime and root directory `backend`.

| Cron field | Value |
| --- | --- |
| Build Command | `python -m pip install -r requirements.txt` |
| Command | `python manage.py process_portal_reminders` |
| Schedule | `15 * * * *` UTC, once an hour |

Set `PYTHON_VERSION`, `DJANGO_ENV`, `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS` and `DATABASE_URL` to the web service values. Start the job after migrations complete. The reminder command uses the database and needs no media disk or Cloudinary credentials.
