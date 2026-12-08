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
python manage.py provision_zone --name "SKSSF Munderi Zone"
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

## Activity configuration

Zone accounts manage Wings and reporting years at **Activity configuration**. Set explicit year dates before publishing new events or submitting independent activity. Historical records without a verified annual mapping remain in unfiltered lists and reports.

Use `GET /api/wings/?choice=1` for active Wing choices and `GET /api/reporting-years/?choice=1` for years and the current year. The Zone reviewer confirms the points for new work. Previously frozen activity and event terms remain attached to their evidence. The M3 sheet in `planning/API_SIMPLIFICATION_MATRIX.xlsx` records the frontend and backend contracts.
