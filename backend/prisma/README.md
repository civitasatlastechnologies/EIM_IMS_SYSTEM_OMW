# Prisma — EIM IMS

Prisma 5 ORM managing a PostgreSQL database.

## Commands (run from `backend/`)

```bash
npm run db:push        # sync schema.prisma → DB (no migration file)
npm run db:migrate     # create named migration + apply
npm run db:seed        # seed all data (idempotent — safe to re-run)
npm run db:setup       # db:push + db:seed (first-time setup)
npm run db:reset       # wipe all tables + re-seed
npm run db:studio      # Prisma Studio at http://localhost:5555
npm run build          # regenerate Prisma client after schema change
```

For production (Neon), use:
```bash
npx prisma migrate deploy   # apply migration history
```

## Schema Overview

| Table | Purpose |
|-------|---------|
| `users` | Auth — username, bcrypt password, role |
| `raw_materials` | Input inventory — stock, price, supplier |
| `finished_products` | Output inventory |
| `bill_of_materials` | Component quantities per finished product |
| `inventory_transactions` | Full audit log of all stock movements |
| `clients` | Customer records |
| `iot_devices` | Device registry + ping status |
| `activity_logs` | User action audit trail |

## Enums

| Enum | Values |
|------|--------|
| `Role` | ADMIN, EDITOR, VIEWER, USER |
| `FinishedProductStatus` | ACTIVE, HOLD |
| `TransactionType` | INWARD, OUTWARD, MANUFACTURE |
| `ItemType` | RAW_MATERIAL, FINISHED_PRODUCT |
| `ClientStatus` | ACTIVE, INACTIVE |
| `IoTDeviceStatus` | ONLINE, OFFLINE, MAINTENANCE |

## Key Constraints

- `users.username` — UNIQUE
- `raw_materials.name` — UNIQUE
- `finished_products.name` — UNIQUE
- `clients.email` — UNIQUE
- `iot_devices.device_id` — UNIQUE
- `bill_of_materials (fp_id, rm_id)` — UNIQUE pair
- BOM entries cascade-delete when parent raw material or finished product is deleted

## Seed Data

`node prisma/seed.js` creates (all upserts, safe to re-run):

| Entity | Count |
|--------|-------|
| Users | 13 (ADMIN + EDITOR + VIEWER) |
| Raw Materials | 28 EV components |
| Finished Products | 8 |
| BOM entries | varies |
| Clients | 15 |

## Connection

Local: `postgresql://s2r2_user:s2r2pass@localhost:5432/s2r2_inventory`  
Production: Neon pooled URL in `DATABASE_URL`, direct URL in `DIRECT_URL`.

See `DATABASE.md` at the repo root for full setup instructions.
