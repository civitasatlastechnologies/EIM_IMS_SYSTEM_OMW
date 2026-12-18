# Deployment Guide

## Local Development

### Requirements

- Node.js 18+
- PostgreSQL 17
- npm 9+

### Steps

```bash
# 1. Database
psql -U postgres -h 127.0.0.1
# Then run the SQL in DATABASE.md to create user + database

# 2. Backend
cd backend
cp .env.example .env     # pre-configured for local PostgreSQL
npm install
npm run db:setup         # create tables + seed data
npm run dev              # http://localhost:4000

# 3. Frontend
cd frontend
cp .env.local.example .env.local
npm install
npm run dev              # http://localhost:3000
```

Verify backend: `Invoke-RestMethod http://localhost:4000/health`

Default login: `admin` / `Admin@EIM2025`

### Ports

| Service | Port |
|---------|------|
| Frontend | 3000 |
| Backend API | 4000 |
| PostgreSQL | 5432 |
| Prisma Studio | 5555 |

---

## Production: Railway + Vercel + Neon

### Architecture

```
Browser
  ↓
Vercel (Next.js)
  ↓  NEXT_PUBLIC_API_URL
Railway (Express)
  ↓  DATABASE_URL
Neon (PostgreSQL serverless)
```

### Step 1 — Neon

1. Create project at [console.neon.tech](https://console.neon.tech), region `ap-southeast-1`.
2. Get pooled and direct connection strings.
3. Apply schema + seed from local machine:
   ```bash
   cd backend
   npx prisma migrate deploy
   node prisma/seed.js
   ```

### Step 2 — Railway (backend)

1. New Project → Deploy from GitHub → Root Directory: `backend`
2. Add environment variables:

| Variable | Value |
|----------|-------|
| `DATABASE_URL` | Neon pooled connection string |
| `DIRECT_URL` | Neon direct connection string |
| `NODE_ENV` | `production` |
| `PORT` | `4000` |
| `JWT_SECRET` | your secret |
| `OWNER_SIG` | `ab33e31dfa52e6d0087078fd205645d09832a8048cc09426c8e759bc8f131ad4` |
| `GROQ_API_KEY` | your Groq API key |
| `TRIAL_LICENSE_KEY` | `Civitas@admin0919` (or set `TRIAL_ENABLED=false`) |
| `FRONTEND_URL` | Vercel URL (update after Vercel deploy) |

3. Deploy → Settings → Networking → Generate Domain → copy Railway URL.
4. Test: `https://YOUR-RAILWAY-URL/health`

### Step 3 — Vercel (frontend)

1. New Project → Import repo → Root Directory: `frontend`
2. Add environment variable:

| Variable | Value |
|----------|-------|
| `NEXT_PUBLIC_API_URL` | `https://YOUR-RAILWAY-URL.up.railway.app` |

3. Deploy → copy Vercel URL.

### Step 4 — Wire together

Railway → Variables → update `FRONTEND_URL` to your Vercel URL. Railway redeploys automatically.

---

## Environment Variables Reference

### Backend (`backend/.env`)

| Variable | Local | Production |
|----------|-------|------------|
| `DATABASE_URL` | `postgresql://s2r2_user:s2r2pass@localhost:5432/s2r2_inventory` | Neon pooled |
| `DIRECT_URL` | (same or omit) | Neon direct |
| `PORT` | 4000 | 4000 |
| `NODE_ENV` | development | production |
| `JWT_SECRET` | s2r2IOT | your secret |
| `FRONTEND_URL` | http://localhost:3000 | Vercel URL |
| `OWNER_SIG` | see above | same |
| `GROQ_API_KEY` | your key | your key |
| `TRIAL_LICENSE_KEY` | Civitas@admin0919 | same |

### Frontend (`frontend/.env.local`)

| Variable | Local | Production |
|----------|-------|------------|
| `NEXT_PUBLIC_API_URL` | http://localhost:4000 | Railway URL |

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| White screen / login fails | Backend not running or `NEXT_PUBLIC_API_URL` wrong |
| `Invalid username or password` | DB not seeded — run `node prisma/seed.js` |
| CORS error | `FRONTEND_URL` on Railway must match your Vercel URL exactly |
| `INTEGRITY VIOLATION` | Missing env var on Railway — check all 9 variables |
| `TRIAL_EXPIRED` | Add valid `TRIAL_LICENSE_KEY` or set `TRIAL_ENABLED=false` |
| `P1001: Can't reach database` | PostgreSQL not running or wrong URL |
| Railway build fails (OpenSSL) | Dockerfile uses node:20-slim + apt OpenSSL — already configured |
| Vercel build fails | Confirm Root Directory is set to `frontend` |
