# EIM IMS — Smart Inventory & Manufacturing System

Inventory and manufacturing management system for **Energy in Motion Limited**, Talegaon, Pune — built by Civitas Atlas Technologies Pvt. Ltd.

## Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14, TypeScript, Tailwind CSS |
| Backend | Node.js, Express.js |
| Database | PostgreSQL 17 (local) / Neon (production) |
| ORM | Prisma 5 |
| AI | Groq SDK — Civi AI assistant |

## Quick Start

```bash
# 1. Database (PostgreSQL must be running)
psql -U postgres -c "CREATE USER s2r2_user WITH PASSWORD 's2r2pass';"
psql -U postgres -c "CREATE DATABASE s2r2_inventory OWNER s2r2_user;"

# 2. Backend
cd backend
cp .env.example .env        # pre-configured for local PostgreSQL
npm install
npm run db:setup             # push schema + seed data
npm run dev                  # http://localhost:4000

# 3. Frontend (new terminal)
cd frontend
cp .env.local.example .env.local
npm install
npm run dev                  # http://localhost:3000
```

Open **http://localhost:3000** and log in with `admin` / `Admin@EIM2025`.

## Default Credentials

| Username | Password | Role |
|----------|----------|------|
| admin | Admin@EIM2025 | ADMIN |
| manager | Manager@EIM2025 | ADMIN |
| store1 | Store@EIM1001 | EDITOR |
| viewer1 | View@EIM1001 | VIEWER |

Full credential list is in `backend/prisma/seed.js`.

## Documentation

| File | Contents |
|------|----------|
| `DATABASE.md` | Schema, local + Neon setup |
| `DEPLOYMENT.md` | Local dev + Railway + Vercel |
| `FEATURES.md` | Full feature reference |
| `backend/README.md` | API endpoints, middleware |
| `frontend/README.md` | Pages, components, auth flow |
| `backend/prisma/README.md` | Prisma commands, schema overview |

## Notes

- Root-level DB setup scripts (`create-local-db.ps1`, `run-after-db-created.ps1`, `setup-local-db.sql`) have been removed. Use `npm run db:setup` from `backend/` instead.
- The `frontend/scripts/make-favicon.js` one-shot script has been removed. Favicons (`app/icon.png`, `app/apple-icon.png`) are already committed to the repo.
