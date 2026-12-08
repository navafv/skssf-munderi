# SKSSF Munderi Zone Management Portal

Manage Zone operations, Cluster and Unit activity reports, events, calendars, points and rankings, announcements, notifications and official reports. Zone accounts administer the portal. Cluster and Unit accounts work within their assigned organization. The interface is English and accepts Malayalam content. PDF reports use the bundled Malayalam fonts under the [SIL Open Font License](backend/portal_updates/fonts/OFL.txt).

## Local development

Use Python 3.12, PostgreSQL 16 and Node.js 24 with npm 11. Create a local database and login role. Copy `.env.example` to `.env` in the repository root, and set your local PostgreSQL values and Cloudinary credentials. Use a separate Cloudinary media prefix for development.

From the repository root, create a virtual environment with `python -m venv .venv`. Activate it with `source .venv/bin/activate` on Linux/macOS or `.venv\Scripts\Activate.ps1` in Windows PowerShell. Then run:

```sh
cd backend
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py provision_zone --name "SKSSF Munderi Zone"
python manage.py provision_zone_admin --initial --username YOUR_ADMIN_USERNAME
python manage.py runserver 127.0.0.1:8000
```

Provision a new database once. Keep the temporary password private and replace it after sign-in. In a second terminal from the repository root:

```sh
cd frontend
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite forwards API requests to Django. In Settings, create a reporting year before publishing new events or finalizing independent activities. Wing assignment is optional.

The [deployment guide](DEPLOYMENT.md) covers Render, Vercel and Neon, coordinated backups, and staged acceptance checks.
