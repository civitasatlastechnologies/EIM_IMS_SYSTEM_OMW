# EIM IMS — Backend API

Express.js + Prisma 5 + PostgreSQL.

## Setup

```bash
cp .env.example .env
npm install
npm run db:setup    # push schema + seed data
npm run dev         # http://localhost:4000
```

Health check: `GET http://localhost:4000/health`

## Scripts

| Script | Command |
|--------|---------|
| Dev server | `npm run dev` |
| Production | `npm run start` |
| Railway deploy | `npm run start:railway` (migrate + generate + start) |
| Regenerate Prisma client | `npm run build` |
| Sync schema to DB | `npm run db:push` |
| Create named migration | `npm run db:migrate` |
| Seed data | `npm run db:seed` |
| First-time setup | `npm run db:setup` |
| Reset + reseed | `npm run db:reset` |
| Prisma Studio | `npm run db:studio` |

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | ✅ | PostgreSQL connection string |
| `DIRECT_URL` | Production | Neon direct URL for migrations |
| `JWT_SECRET` | ✅ | Token signing secret |
| `FRONTEND_URL` | ✅ | CORS allowed origin |
| `OWNER_SIG` | ✅ | Ownership HMAC — do not change |
| `PORT` | No | Default: 4000 |
| `NODE_ENV` | No | `development` / `production` |
| `GROQ_API_KEY` | No | Groq key for Civi AI narrative |
| `TRIAL_LICENSE_KEY` | No | License key (or set `TRIAL_ENABLED=false`) |

## API Endpoints

All routes require `Authorization: Bearer <token>` except `/api/auth/login` and `/health`.

### Auth
| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/auth/login` | Returns JWT |

### Raw Materials
| Method | Path |
|--------|------|
| GET | `/api/raw-materials` |
| POST | `/api/raw-materials` |
| GET/PUT/DELETE | `/api/raw-materials/:id` |
| POST | `/api/raw-materials/:id/inward` |
| POST | `/api/raw-materials/:id/outward` |
| POST | `/api/raw-materials/import` |
| GET | `/api/raw-materials/export/pdf` |

### Finished Products
| Method | Path |
|--------|------|
| GET | `/api/finished-products` |
| POST | `/api/finished-products` |
| GET/PUT/DELETE | `/api/finished-products/:id` |
| POST | `/api/finished-products/import` |
| GET | `/api/finished-products/export/pdf` |

### Manufacture & BOM
| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/manufacture/bom/all` | All BOMs |
| GET/POST | `/api/manufacture/bom/:id` | Per-product BOM |
| GET | `/api/manufacture/feasibility/:id?qty=N` | Pre-flight check |
| POST | `/api/manufacture/inward` | Stock in |
| POST | `/api/manufacture/outward` | Stock out (FP) |
| POST | `/api/manufacture/produce` | Manufacture — deducts BOM from RM |
| GET | `/api/manufacture/transactions` | Paginated transaction log |

### Other Modules
| Prefix | CRUD |
|--------|------|
| `/api/clients` | GET, POST, GET/:id, PUT/:id, DELETE/:id, import, export/pdf |
| `/api/iot-devices` | GET, POST, GET/:id, PUT/:id, DELETE/:id, PATCH/:id/ping |
| `/api/users` | GET, POST, GET/me, PUT/:id, DELETE/:id |
| `/api/activity` | GET, GET/users, DELETE |
| `/api/dashboard` | GET /stats |
| `/api/intelligence` | GET, POST /chat, GET /export/pdf |
| `/api/trial` | POST /activate |
| `/health` | GET (no auth) |

## Middleware Order

```
compression()
helmet()
cors()
requestSizeLimit
express.json()
morgan()
validateRequest
req.prisma = prisma
/api/trial   (exempt from guards)
checkIntegrity
checkTrial
API routes + rate limiters
```

## Roles

| Role | Access |
|------|--------|
| ADMIN | Full — users, IoT, delete, clear logs |
| EDITOR | CRUD on inventory, clients, BOM, manufacture |
| VIEWER | Read-only |
