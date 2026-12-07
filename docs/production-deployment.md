# Production deployment

Target Ubuntu 24.04 LTS, Python 3.12, PostgreSQL 16, the Ubuntu Nginx package, systemd, cron and a single HTTPS hostname. The examples use portal.example.invalid. Replace it with a DNS hostname you control in the site templates and environment file. Run the deployment against staging first using the [acceptance checklist](production-acceptance.md).

## Prepare the host

1. Point the domain's A record to the VPS. Add AAAA only when IPv6 reaches this VPS. Permit the configured SSH port before enabling the firewall, then permit TCP 80 and 443. Keep PostgreSQL and Gunicorn on loopback. Validate SSH key access in another session before disabling password login and direct root login. Enable Ubuntu security updates and monitor package updates, disk space and backup failures.
2. Install the Ubuntu packages below. Install the verified frontend toolchain for C7.1, Node.js 24.22.3 and npm 11.19.1, using signed distribution packages or verified official binaries. Use an administrative operator for deployment, a restricted account for the application and root for the service files and TLS key.

   ~~~sh
   sudo apt update
   sudo apt install nginx postgresql python3.12 python3.12-venv tzdata certbot cron unzip ca-certificates openssl util-linux
   sudo useradd --system --user-group --home-dir /nonexistent --shell /usr/sbin/nologin skssf
   sudo install -d -o root -g root -m 0755 /srv/skssf /srv/skssf/releases /srv/skssf/shared \
     /srv/skssf/public-assets /var/lib/letsencrypt /usr/local/libexec/skssf
   sudo install -d -o root -g skssf -m 0750 /etc/skssf
   sudo install -d -o skssf -g skssf -m 0700 /srv/skssf/shared/media /srv/skssf/shared/private-media
   sudo install -d -o root -g root -m 0700 /var/backups/skssf
   sudo test -e /srv/skssf/shared/ops.lock || sudo install -o root -g skssf -m 0660 /dev/null /srv/skssf/shared/ops.lock
   ~~~

   Retain the shared lock file across releases. The release files and served asset pool must be root-writable only when activated. Use package-managed Nginx and PostgreSQL services.

## Create PostgreSQL credentials

On a fresh host, open an administrative psql session with sudo -u postgres psql -v ON_ERROR_STOP=1. Run the following once. Reuse the existing database and role on an update. The interactive password command keeps the password out of shell arguments and SQL history. Choose a unique hex password and store it in the restricted portal environment file. The role owns only this application's database and needs no privileged cluster roles or extensions.

~~~sql
CREATE ROLE skssf LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
SET password_encryption = 'scram-sha-256';
\password skssf
CREATE DATABASE skssf_munderi OWNER skssf ENCODING 'UTF8' TEMPLATE template0;
REVOKE ALL ON DATABASE skssf_munderi FROM PUBLIC;
\connect skssf_munderi
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
~~~

Keep PostgreSQL listen_addresses on localhost. The applicable pg_hba.conf entries must allow local socket peer authentication mapping OS user skssf to role skssf for backup and SCRAM for Django's TCP connection to 127.0.0.1. Place any app-specific rules before broader matching rules. Reload PostgreSQL after editing the configuration.

~~~text
local   skssf_munderi   skssf                 peer
host    skssf_munderi   skssf   127.0.0.1/32  scram-sha-256
~~~

## Configure the environment

Install these files from the extracted project once. Subsequent changes should preserve existing live values.

~~~sh
sudo install -o root -g skssf -m 0640 deploy/portal.env.example /etc/skssf/portal.env
sudo install -o root -g root -m 0600 deploy/maintenance.conf.example /etc/skssf/maintenance.conf
~~~

- Set DJANGO_APP_DOMAIN, DJANGO_ALLOWED_HOSTS and DJANGO_CSRF_TRUSTED_ORIGINS for the exact HTTPS origin. The CSRF origin field can be blank for the single same-origin site.
- Set DJANGO_SECRET_KEY to unique random material of at least 50 characters, such as 64 hex characters generated privately with OpenSSL. Set POSTGRES_PASSWORD to the SCRAM login password. Use unquoted single-line hex values for both credentials and keep them out of version control, histories, logs and support tickets. Keep the database name, user, host and port as unquoted assignments for backup validation.
- Use DJANGO_ENV=production. The production service and jobs set it explicitly. DEBUG is off, cookies are Secure, the session cookie is HTTP-only, and HTTPS is required. Django trusts proxy headers only from loopback when DJANGO_TRUST_LOOPBACK_PROXY is enabled. Nginx overwrites the trusted scheme and IP headers. Keep direct port 8000 access limited to trusted local processes and avoid adding untrusted VPS tenants.
- Set DJANGO_ZONE_TIMEZONE before first provisioning. The persisted zone timezone takes precedence for business dates. Set the session age, login limits and optional browser-close behavior using the example. HSTS is set at the public Nginx edge by skssf-headers.conf. Keep its max-age aligned with DJANGO_HSTS_SECONDS and enable it for real traffic after HTTPS works.
- Keep DJANGO_STATIC_ROOT blank for the release-local collected static directory. Use both fixed shared upload paths in the templates. Production image and PDF inputs are capped at 2 MiB each, with any lower workflow limits still in force. Nginx caps request bodies at 3 MiB. Change the corresponding settings and test the workflow if adjusting limits.

## Stage a release and initialize

Keep the bundled `frontend/package-lock.json` with the release. A clean install, dependency tree check and production build succeeded in the isolated Linux workspace with Node.js 24.22.3 and npm 11.19.1. See the [C7.1 verification record](../CORRECTION_C7.1.md).

In the examples, choose an ID with letters, numbers, underscores or hyphens. Keep the virtual environment at its final absolute path. Extract the source as an ordinary deployment operator and copy the contents of the project root (including example files) into the prepared release directory. Avoid copying a local .env or existing dependency or build directories.

~~~sh
release_id=initial
release="/srv/skssf/releases/$release_id"
sudo install -d -o "$(id -un)" -g "$(id -gn)" -m 0755 "$release"
# Copy the project contents to "$release" now.
umask 022
python3.12 -m venv "$release/.venv"
"$release/.venv/bin/python" -m pip install -r "$release/backend/requirements.txt"
"$release/.venv/bin/python" -m pip freeze > "$release/.deploy-requirements.lock"
(
  cd "$release/frontend"
  test -f package-lock.json && npm ci && npm run build
)
~~~

Keep the approved frontend lockfile, Python dependency snapshot and exact release source in protected release records. For intentional dependency changes, update the manifest and regenerate the lockfile together in staging. Review the resolved changes and repeat `npm ci`, `npm ls --all` and `npm run build` before releasing. The frontend build uses root-relative assets and /api/ on the current origin. The Vite development proxy is for local use.

~~~sh
sudo chown -R root:root "$release"
sudo chmod -R a+rX "$release/frontend/dist"
sudo install -d -o skssf -g skssf -m 0755 "$release/backend/staticfiles"
manage() {
  sudo -u skssf /usr/bin/env DJANGO_ENV=production DJANGO_ENV_FILE=/etc/skssf/portal.env \
    "$release/.venv/bin/python" "$release/backend/manage.py" "$@"
}
manage check --deploy
manage migrate --plan
manage migrate --noinput
manage collectstatic --noinput
sudo chown -R root:root "$release/backend/staticfiles"
sudo chmod -R a+rX "$release/backend/staticfiles"
manage provision_zone --name "SKSSF Munderi Zone" --code munderi
manage provision_zone_admin --initial --username YOUR_USERNAME
~~~

The Zone initializer keeps existing values when called again with the same code. The initial administrator command refuses a second bootstrap if a Zone superuser exists. Record the temporary password in a private terminal, sign in and change it immediately. Avoid recording the command output. Create subsequent accounts through the Zone Accounts workspace. API clients must submit a one-time write-only 43-character base64url password made from 32 cryptographically random bytes. The API and audit history return no plaintext password.

## Activate Nginx, HTTPS and systemd

1. Copy deploy/nginx/bootstrap.conf to /etc/nginx/sites-available/skssf-portal, substitute the real hostname, and enable the site with a symlink in /etc/nginx/sites-enabled/. Remove the stock sites-enabled/default link if this is a dedicated VPS. Run sudo nginx -t, then sudo systemctl reload nginx. The temporary HTTP site serves only the ACME challenge.
2. Request the TLS certificate with sudo certbot certonly --webroot -w /var/lib/letsencrypt --cert-name YOUR_DOMAIN -d YOUR_DOMAIN. Replace the enabled site's source file with deploy/nginx/portal.conf, substitute the same hostname in the certificate paths and server names, and install the snippets as /etc/nginx/snippets/skssf-headers.conf and /etc/nginx/snippets/skssf-proxy.conf. Check and reload Nginx. HTTP now redirects to TLS while leaving ACME challenges available.
3. Install deploy/bin/certbot-reload-nginx.sh as root-owned executable /etc/letsencrypt/renewal-hooks/deploy/skssf-nginx. Enable certbot.timer, then verify renewal with sudo certbot renew --dry-run. The deploy hook checks Nginx config before reloading after renewal.
4. Install the service and operational scripts, activate the initial release and start the service.

   ~~~sh
   sudo install -m 0644 deploy/systemd/skssf-portal.service /etc/systemd/system/skssf-portal.service
   sudo install -m 0755 deploy/bin/job.sh deploy/bin/backup.sh deploy/bin/switch-release.sh /usr/local/libexec/skssf/
   sudo systemctl daemon-reload
   sudo install -m 0644 /dev/null /srv/skssf/shared/maintenance
   sudo /usr/local/libexec/skssf/switch-release.sh "$release_id"
   sudo systemctl enable --now skssf-portal.service
   curl --fail -H 'Host: YOUR_DOMAIN' -H 'X-Forwarded-Proto: https' http://127.0.0.1:8000/api/health/
   ~~~

5. After the health response and a database-backed staging check through the loopback proxy headers, remove the marker with sudo rm /srv/skssf/shared/maintenance and verify public HTTPS. Sign in at the portal and configure Zone branding, Clusters, Units, committee terms and designations, then activity categories, reporting periods and policies as needed. Restrict Django admin access to the authorized Zone superusers. Install deploy/cron/skssf-portal as root-owned mode 0644 at /etc/cron.d/skssf-portal after verifying notification and backup workflows. Enable the Ubuntu cron service.

Gunicorn starts with two sync workers and a 120-second timeout. Use one worker on a memory-constrained host if necessary, or raise the count gradually after measuring peak PDF export memory and concurrent traffic. The timeout is capped at 240 seconds and the Nginx upstream read timeout is 250 seconds. Keep memory and worker limits conservative for on-demand exports. Use systemd for restarts. The service preserves writes in the shared directories and uses journald.

## Serving and troubleshooting

Nginx serves React navigation from index.html while proxying the API and Django admin. The Vite asset pool retains hashed files for still-open clients. HTML and the service worker revalidate or use no-store. Django sends private files over authorized API endpoints. Nginx has no private media alias or proxy cache.

- A redirect loop usually indicates an incorrect proxy scheme header or missing loopback trust. Check the active Nginx config and Django environment without printing secret values.
- For CSRF failures check the browser URL, exact origin, proxy scheme, cookies and the token set by the app. Avoid weakening cookie or CSRF policy as a workaround.
- For 502 or 503 check systemctl status skssf-portal, the marker, release link and journalctl -u skssf-portal. Treat a liveness success and a database-backed page success as separate checks.
- For broken assets compare the root-relative request path, permissions and content type. Check the versioned pool, server site and service worker update prompt. For failed backups see the skssf-backup and skssf-jobs journal tags.
- The PDF pipeline uses ReportLab 4.5.1 and uharfbuzz 0.57.0 from requirements.txt with bundled regular and bold Noto Sans Malayalam under the SIL Open Font License. Standard Python 3.12 wheels on Ubuntu x86-64 or ARM64 and Windows x86-64 need no installed system fonts. Choose a supported platform if either wheel is unavailable. Keep the font directory intact. Poppler is optional for the manual text extraction check. See the [verification fixture](malayalam-pdf-verification.md).

Reference documentation is available for [Django deployment](https://docs.djangoproject.com/en/5.2/howto/deployment/checklist/), [Gunicorn deployment](https://docs.gunicorn.org/en/stable/deploy.html), and [Certbot](https://eff-certbot.readthedocs.io/en/stable/using.html).
