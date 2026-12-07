# SKSSF Munderi Zone Management Portal

Django and PostgreSQL power the API. React and Vite provide the Zone, Cluster and Unit workspaces and an installable PWA. The cloud configuration uses Render, Vercel and Neon. See [DEPLOYMENT.md](DEPLOYMENT.md) for setup.

## Local development

Use Python 3.12, PostgreSQL 16 and Node.js 24 with npm 11. Create a local PostgreSQL database and login role, copy .env.example to .env in the repository root, and set its POSTGRES_* values. Use only a local development database for these steps.

From the repository root:

```sh
python -m venv .venv
source .venv/bin/activate
cd backend
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py provision_zone --name "SKSSF Munderi Zone" --code MUNDERI
python manage.py provision_zone_admin --initial --username YOUR_ADMIN_USERNAME
python manage.py runserver 127.0.0.1:8000
```

On Windows PowerShell, activate with `.venv\Scripts\Activate.ps1`. Keep the displayed temporary password private and replace it at first sign-in.

From frontend/ in a second terminal:

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Vite forwards local API calls to Django. For PDFs, the bundled Malayalam fonts are covered by the [SIL Open Font License](backend/portal_updates/fonts/OFL.txt).

## Activity configuration APIs

Zone configuration forms use `GET /api/activity-config/options/` with optional comma-separated `families=terms,wings,categories`. Omission returns all three families. Invalid or repeated parameters return a field validation error. Event and announcement targeting use their paginated eligible-organization endpoints.

`GET /api/activity-config/choices/` remains a supported read-only compatibility endpoint for eligible signed-in Zone, Cluster and Unit accounts. It returns active wings and categories, open reporting periods, assigned and independent scoring/submission defaults and targeting enums. Optional `wing` and `category` identify active records for default resolution. The endpoint returns no recipients. Defaults describe current configuration, while submitted records retain their own snapshots. The portal has no internal consumer. New integrations should use the role-appropriate event or activity options endpoints. Confirm that external callers no longer depend on this route before retiring it.
