# Temporary cloud deployment

Use the Vercel production domain as the portal URL. Vercel forwards named paths to the public HTTPS origin of a Render Python Web Service. Render runs Django against Neon PostgreSQL and holds uploads on its persistent disk. Django sessions, CSRF checks and file permissions still apply. This edition has been checked statically. Complete the hosting smoke checks below before inviting users.

## 1. Create the Neon database

Create a Neon project and use PostgreSQL 16 for a new database if offered. Choose a region close to Render. In the Neon **Connect** dialog, select the intended project branch, database and application role. Copy the pooled URL with **Connection pooling** on and the direct URL with it off. Use the same target database and branch for both. A new database needs a role permitted to run the supplied schema migrations. For an existing database, confirm the selected branch and take a backup before changes.

Keep Neon's TLS parameters, typically `?sslmode=require&channel_binding=require`. The deployment accepts the copied PostgreSQL URL and preserves escaped credentials. Keep both URLs private. For a pooled hostname, Django disables server-side cursors and psycopg automatic prepared statements. The default request connection age is zero and connection establishment is bounded. A database outage can affect API requests while the process health endpoint remains up. Monitor Neon connectivity and Render status separately. [Neon connection pooling](https://neon.com/docs/connect/connection-pooling) · [Neon plan limits](https://neon.com/docs/introduction/plans)

## 2. Create the Render backend and configure its environment

Place the contents of this project in a private Git repository and connect it in Render. Select **New → Blueprint** and choose the repository with render.yaml. Review the paid Starter Web Service and the 1 GB persistent disk at /var/data before applying. Render uses backend/ as the service root and runs the build, pre-deploy and start commands from that directory. A manual Web Service can use the same settings and disk. Keep auto-deploy off during initial setup. The build installs requirements and runs collectstatic. WhiteNoise serves only the collected /static/ files. Gunicorn listens on Render's assigned PORT.

| Render variable | Value |
|---|---|
| `PYTHON_VERSION` | `3.12.16`, set by the Blueprint. |
| `DJANGO_ENV` | `production`, set by the Blueprint. |
| `DJANGO_SECRET_KEY` | Generate a private random key, for example `openssl rand -hex 32`, and paste it into the Render secret field. Keep it stable across deploys. |
| `DATABASE_URL` | Pooled Neon PostgreSQL URL for Web Service and reminder job traffic. |
| `MIGRATION_DATABASE_URL` | Direct Neon URL for the Web Service's pre-deploy step only. |
| `DJANGO_ALLOWED_HOSTS` | Exact Vercel production hostname, with no scheme. Comma-separate additional approved names. On the Web Service the Render-provided hostname is allowed automatically. Set the Vercel name after assignment. |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | Exact `https://` Vercel production origin with no trailing slash. Omit until you know the name, then set it before sign-in. |
| `DJANGO_DB_CONN_MAX_AGE` | Optional. Leave unset for the URL default of `0`. |
| `DJANGO_ZONE_TIMEZONE` | Optional. Default `Asia/Kolkata`. |
| `PORT`, `RENDER`, `RENDER_SERVICE_TYPE`, `RENDER_EXTERNAL_HOSTNAME` | Supplied by Render. Leave platform values in place. |

Use the production Vercel hostname as the user-facing portal. Django accepts the HTTPS scheme from the Render web proxy and ignores forwarded client IP headers. Network login limits can therefore be shared by users behind the same proxy peer. Per-account throttling remains active. The existing public /api/health/ endpoint probes the web process and does not expose database details. [Render Web Services](https://render.com/docs/web-services) · [Render edge HTTPS](https://render.com/tutorials/web-service-vs-static-site/web-services) · [Render Blueprints](https://render.com/docs/blueprint-spec)

## 3. Migrate and provision once

The paid Render pre-deploy step applies migrations with the direct Neon URL before Gunicorn starts. Its failure stops the deployment. Use one migration runner. Avoid a simultaneous manual migration or a second service applying the same migration graph. Check the successful pre-deploy result in Render before provisioning.

Open a private **Shell** on the deployed Web Service. From its backend/ root, provision a new database once:

```sh
DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py provision_zone --name "SKSSF Munderi Zone"
DATABASE_URL="$MIGRATION_DATABASE_URL" python manage.py provision_zone_admin --initial --username YOUR_ADMIN_USERNAME
```

Replace the username. Keep the one-time password in the private terminal and change it at sign-in. Do not put provisioning in a build step or paste credentials into deployment logs. On an existing provisioned database, skip these commands.

For the M2 database upgrade, use a verified matched database and disk backup and place the application in maintenance and pause the reminder schedule for the entire migration graph. Rehearse on an isolated restore first. Review the reporting-year exceptions and rollback limits in planning/M2_IMPLEMENTATION_SUMMARY.md. Work that cannot be mapped safely remains visible as unassigned. A new deployment needs a Zone-defined reporting year before publishing events or finalizing independent activities.

## 4. Deploy Vercel and finish the proxy setup

In Vercel, import the same repository. Select **frontend** as the Root Directory and **Vite** as the framework. frontend/vercel.json sets `npm ci`, `npm run build` and output `dist`. Preserve package-lock.json. Vercel selects a supported Node release that matches package.json. The unchanged `>=22.12.0` range can select a newer major than Node 24 used in C8.3, so confirm the version in Build Logs.

| Vercel variable | Value |
|---|---|
| `RENDER_BACKEND_ORIGIN` | Set in **Settings → Environment Variables → Production** to the exact service HTTPS origin shown by Render, for example `https://your-service.onrender.com`. Omit any trailing slash, /api suffix, query, or fragment. |

Set the value before the production deploy, or redeploy after adding it. Vercel expands the value in the edge route. Do not prefix it with `VITE_`. Do not put any database URL or Django secret in Vercel. If you use another Vercel domain, add its exact hostname to `DJANGO_ALLOWED_HOSTS` and its exact HTTPS origin to `DJANGO_CSRF_TRUSTED_ORIGINS` in Render and redeploy Render. Trust additional domains only when deliberately approved. [Vercel route environment variables](https://vercel.com/docs/project-configuration/vercel-json#using-environment-variables-in-routes) · [Vercel Node versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)

Browser requests use the same Vercel origin for /api/, /admin/ and Django /static/. The API rule also carries private downloads and PDF and XLSX reports. Raw /media/ and /private-media/ return 404. The SPA fallback serves application navigation after filesystem lookup. Django sets host-only cookies with SameSite=Lax, Secure on both cookies, and HttpOnly on the session cookie. The browser reads the CSRF cookie for the existing CSRF request header. A separate CORS policy is unnecessary for this design.

## 5. Keep media on the disk

Attach the disk to the Web Service at /var/data. The default directories are /var/data/media for retained legacy files and /var/data/private-media for private assets. Gunicorn refuses to start unless that mount exists and is writable. Leave the default storage paths in place. Django still validates and streams files through permission-checked endpoints. Keep the disk and its backups private. When importing old data, copy both upload trees to their corresponding directories with the original relative paths in addition to transferring the database. A Neon-only restore cannot recover uploads. Plan separate backups for the database and disk and monitor free space.

A Render disk is available only on a paid Web Service and to one service instance. The disk is not mounted in builds, pre-deploy commands, one-off jobs or cron services. Deploys with a disk can briefly interrupt requests. The free Web Service has an ephemeral filesystem and cannot run this media configuration. [Render persistent disks](https://render.com/docs/disks) · [Render free-plan limits](https://render.com/docs/free)

## 6. Schedule reminders

In Render choose **New → Cron Job** and connect the same repo and branch. Use the backend root, Python runtime and the following settings:

| Setting | Value |
|---|---|
| Build command | `python -m pip install -r requirements.txt` |
| Command | `python manage.py process_portal_reminders` |
| Schedule | `15 * * * *` in UTC, once per hour. |
| Environment | `PYTHON_VERSION=3.12.16`, `DJANGO_ENV=production`, the same `DATABASE_URL` and `DJANGO_SECRET_KEY`, and `DJANGO_ALLOWED_HOSTS` set to the exact Vercel production hostname. Match any `DJANGO_ZONE_TIMEZONE` override. |

Django calculates reminder eligibility in application time. The existing command uses a database transaction and Zone row lock. Notification deduplication remains in place. The job is database-only and needs neither the disk nor the migration URL. Enable it once after migrating and provisioning. Render Cron Jobs are separately billed. Without one, reminders are not generated automatically. An authorized operator can run the command manually from the Web Service shell. Other application notifications continue to use their normal workflow. [Render Cron Jobs](https://render.com/docs/cronjobs)

## 7. Verify the deployed portal

- Check /api/health/ on both origins. Verify the Vercel response is JSON and that an unknown API path never returns the SPA. Open a deep frontend route directly and check /admin/ and its static assets.
- From the Vercel origin, sign in, reload, change a temporary password and sign out with staging accounts. Inspect Cookie and Set-Cookie and the CSRF request header in your browser. Confirm the session cookie is HttpOnly, both cookies are Secure, cookies belong to the Vercel host, login and writes have no redirect loops, and a missing CSRF token is rejected.
- Upload a supported file near the application's 2 MiB file limit and download it as the authorized party. Test a non-recipient, the raw media path and a second upload after a redeploy. For representative PDF and XLSX reports, confirm full file size, MIME, Content-Disposition and private/no-store headers. Check both direct Render and Vercel health and logs when diagnosing gateway failures.
- Confirm the PWA installs. Check /sw.js revalidation, the latest worker on redeploy, the offline shell and that logged-in API, report and private-file requests never enter browser Cache Storage.
- Check the reminder job for a due test record and verify that a rerun does not duplicate its notification.

Vercel uses external routing here, so the 4.5 MB Vercel Function request/response limit is not the rule for these paths. The external origin has a 120-second initial-response and idle timeout. Gunicorn also has a 120-second worker timeout. The hosting path has not been exercised for cookie or download header fidelity, near-limit multipart requests or large reports. If a large request fails during smoke checks, confirm the platform's current limits and retry with a smaller upload or narrower report filters. Vercel Hobby is limited to personal, non-commercial use under its terms. Render disk-backed compute and scheduling require paid services. Neon Free has compute, storage and network quotas, and idle compute can add latency. [External rewrites](https://vercel.com/docs/routing/rewrites) · [Vercel upstream timeout](https://vercel.com/changelog/cdn-origin-timeout-increased-to-two-minutes) · [Vercel Functions limits](https://vercel.com/docs/functions/limitations) · [Hobby terms](https://vercel.com/legal/terms)

## 8. Update and redeploy

Back up Neon and the media disk separately before a release that changes schema or files. Push the updated source and existing lockfile. Trigger Render once and confirm the pre-deploy migration and health. Redeploy Vercel, keeping the proxy environment variable and expected production domain. Confirm sign-in, a private download and the service worker update again. If you change dependency declarations intentionally, update and review the frontend lockfile with the manifest. A code rollback does not undo a database migration. Coordinate any database restore separately with the matching media backup.

The M3 interface requires the matching backend and frontend releases. Deploy them in the same maintenance window, then reload open browsers and verify the installed PWA is on the new release. M3 adds no migrations. An installation still on the pre-M2 schema needs the existing M2 upgrade first.
