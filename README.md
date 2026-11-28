# Staff Management System

Full CRUD staff manager. Node.js + SQLite, **zero npm dependencies** (uses the built-in `node:sqlite`, Node ≥ 22.5).

## Run

```bash
npm start            # → http://localhost:3000
```

Data is stored in `staff.db` (created and seeded with 8 sample staff on first run). Delete the file to reset.
Env vars: `PORT` (default 3000), `DB_FILE` (default `./staff.db`).

## Live demo (GitHub Pages)

**https://khievpov.github.io/staff-management/**

GitHub Pages only hosts static files, so the online version runs in **demo mode**: the frontend detects that no
API server is present and switches to a browser-only backend (`public/local-api.js`) that stores records in
`localStorage`. All CRUD features work, but data is saved per browser and isn't shared between visitors.
Running `npm start` locally uses the real SQLite database.

Deployment is automatic: every push to `main` runs `.github/workflows/pages.yml`, which publishes the `public/` folder.
One-time setup: repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Features
- **Create** staff via a validated form (client + server validation, unique Employee ID & email)
- **Read**: paginated table, search (name/email/ID/position), filter by department & status, sortable columns, detail view
- **Update** via edit form (PUT) or partial update (PATCH)
- **Delete** with confirmation
- Summary stats (total, active, on leave, average salary), light/dark theme, responsive layout

## REST API

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/staff?search=&department=&status=&sort=&order=asc\|desc&page=&limit=` | List staff (paginated) |
| GET | `/api/staff/:id` | Get one |
| POST | `/api/staff` | Create → `201` |
| PUT | `/api/staff/:id` | Full update |
| PATCH | `/api/staff/:id` | Partial update |
| DELETE | `/api/staff/:id` | Delete → `204` |
| GET | `/api/stats` | Headcount & salary summary |
| GET | `/api/meta` | Allowed departments & statuses |

Errors: `422` validation (`fields` map), `409` duplicate, `404` not found.

## Fields
`employee_id`, `first_name`, `last_name`, `email`, `phone`, `department`, `position`, `salary` (monthly USD), `hire_date` (YYYY-MM-DD), `status` (Active / On Leave / Terminated), plus `created_at` / `updated_at`.

## Files
- `server.js` — HTTP server, REST API, SQLite schema & validation
- `public/index.html`, `public/styles.css`, `public/app.js` — frontend
