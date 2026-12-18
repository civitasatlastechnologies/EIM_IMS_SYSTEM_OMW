# Database Guide

PostgreSQL managed via Prisma 5. Local dev uses PostgreSQL 17; production uses Neon serverless PostgreSQL.

## Local Setup

### 1. Create database

```powershell
psql -U postgres -h 127.0.0.1
```

```sql
CREATE USER s2r2_user WITH PASSWORD 's2r2pass';
CREATE DATABASE s2r2_inventory OWNER s2r2_user;
GRANT ALL PRIVILEGES ON DATABASE s2r2_inventory TO s2r2_user;
\c s2r2_inventory
GRANT ALL ON SCHEMA public TO s2r2_user;
```

Or use pgAdmin 4: create login role `s2r2_user` with password `s2r2pass`, then create database `s2r2_inventory` owned by that role.

### 2. Configure .env

```env
DATABASE_URL="postgresql://s2r2_user:s2r2pass@localhost:5432/s2r2_inventory"
```

### 3. Create tables + seed

```bash
cd backend
npm run db:setup    # = db:push + db:seed
```

### Local connection details

| Field | Value |
|-------|-------|
| Host | localhost |
| Port | 5432 |
| Database | s2r2_inventory |
| Username | s2r2_user |
| Password | s2r2pass |

---

## Neon (Production)

1. Create project at [console.neon.tech](https://console.neon.tech), region `ap-southeast-1`.
2. Get two connection strings from Connection Details:
   - **Pooled** (Pooler ON) → `DATABASE_URL`
   - **Direct** (Pooler OFF) → `DIRECT_URL`

```env
DATABASE_URL="postgresql://...pooler...neon.tech/neondb?sslmode=require"
DIRECT_URL="postgresql://...neon.tech/neondb?sslmode=require"
```

3. Apply migrations and seed from your machine:

```bash
cd backend
npx prisma migrate deploy
node prisma/seed.js
```

---

## Schema

| Table | Description |
|-------|-------------|
| `users` | Auth — username, bcrypt password, role |
| `raw_materials` | Input inventory — stock, price, supplier |
| `finished_products` | Output inventory |
| `bill_of_materials` | Component quantities per finished product |
| `inventory_transactions` | Full audit log of all stock movements |
| `clients` | Customer records |
| `iot_devices` | Device registry + ping status |
| `activity_logs` | User action audit trail |

**Enums:** `Role` (ADMIN/EDITOR/VIEWER/USER), `FinishedProductStatus` (ACTIVE/HOLD), `TransactionType` (INWARD/OUTWARD/MANUFACTURE), `ItemType` (RAW_MATERIAL/FINISHED_PRODUCT), `ClientStatus` (ACTIVE/INACTIVE), `IoTDeviceStatus` (ONLINE/OFFLINE/MAINTENANCE)

**Key unique constraints:** `users.username`, `raw_materials.name`, `finished_products.name`, `clients.email`, `iot_devices.device_id`, BOM `(fp_id, rm_id)` pair.

---

## Prisma Commands

```bash
# From backend/
npm run db:push        # sync schema → DB
npm run db:migrate     # create + apply named migration
npm run db:seed        # seed all data (idempotent)
npm run db:setup       # push + seed (first-time)
npm run db:reset       # wipe all + re-seed
npm run db:studio      # GUI at http://localhost:5555
npm run build          # regenerate Prisma client
```

---

## Backup / Restore (local)

```powershell
# Backup
pg_dump -U s2r2_user -h 127.0.0.1 -d s2r2_inventory -F c -f backup.dump

# Restore
pg_restore -U s2r2_user -h 127.0.0.1 -d s2r2_inventory -F c backup.dump
```

---

## Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| `P1001` | PostgreSQL not running | `Start-Service postgresql-x64-17` |
| `P1003` | Database not created | Run the SQL above |
| `password authentication failed` | Wrong credentials | Verify in pgAdmin |
| `permission denied for schema public` | Missing grant | `GRANT ALL ON SCHEMA public TO s2r2_user;` |
| `P2002` | Duplicate seed data | `npm run db:reset` |
| `Prisma Client out of sync` | Schema changed | `npm run build` |
