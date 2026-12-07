# SKSSF Munderi Zone Management Portal

Django 5.2 LTS, Django REST Framework and PostgreSQL power the same-origin React/Vite portal. The interface is English and accepts Malayalam Unicode content. Zone, Cluster and Unit are the three roles.

## Local development

1. Create a fresh UTF-8 PostgreSQL database owned by a local login without superuser privileges. Copy [the local environment example](.env.example) to the project root as .env and fill in the database credentials. The example selects development, limits Django to loopback hosts, and defaults to Asia/Kolkata.
2. From backend/, create a Python 3.12 virtual environment, install requirements.txt and run the commands below. Activate the virtual environment using the command for your OS.

   ~~~sh
   python -m pip install -r requirements.txt
   python manage.py migrate
   python manage.py provision_zone --name "SKSSF Munderi Zone" --code munderi
   python manage.py provision_zone_admin --initial --username YOUR_USERNAME
   python manage.py runserver 127.0.0.1:8000
   ~~~

3. From frontend/ use a maintained even-numbered Node.js LTS version 22.12 or newer. For local exploration, `npm install` resolves the manifest ranges. For a reproducible install, follow the [C7 lockfile verification procedure](CORRECTION_C7.md#dependency-reproducibility) and use `npm ci` with the approved lockfile. Run `npm run dev`. Open the loopback URL shown by Vite, sign in with the one-time password and change it immediately. Keep initial provisioning output in a private terminal. Vite forwards /api/, /admin/ and /static/ to Django, so open /admin/ from the same Vite origin if needed.

## Production

- [Ubuntu installation, environment and initial setup](docs/production-deployment.md)
- [Scheduled jobs, backups, recovery, updates and rollback](docs/operations.md)
- [Feature inventory by role](docs/feature-inventory.md)
- [Production acceptance checklist](docs/production-acceptance.md)
- [Malayalam PDF rendering fixture and instructions](docs/malayalam-pdf-verification.md)

The liveness endpoint GET /api/health/ confirms the Django process responds. Use a signed-in data page to verify the database and application workflows. Keep both upload roots private. On existing installations, back up PostgreSQL and uploads together before applying the preserved migration history.

[Activity configuration choice API contracts](docs/activity-configuration-api.md)
