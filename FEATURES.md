# EIM IMS — Feature Reference

## 1. Authentication

- JWT-based login (8-hour token)
- Auto-logout on inactivity (15 min)
- Redirect to `/login` on token expiry or 401

**Roles:**

| Role | Access |
|------|--------|
| ADMIN | Full — users, IoT, delete, clear logs |
| EDITOR | CRUD on inventory, clients, BOM, manufacture |
| VIEWER | Read-only |

---

## 2. Raw Materials

- CRUD with: name, category, description, quantity, unit, supplier, location, min stock, unit price
- **Inward / Outward** stock movements — creates audit transaction
- Status derived from quantity: `active` (> min), `low` (≤ min), `out` (= 0)
- Grid + Table views with filters (search, category, status)
- Export: CSV, Excel (.xlsx), PDF (landscape)
- Bulk import via Excel/CSV with downloadable template

---

## 3. Finished Products

- CRUD with: name, qty, unit, category, location, supplier, min stock, price, status (ACTIVE/HOLD)
- **Inward / Outward / Manufacture** stock movements
- stockStatus: `active` / `low` / `out` (computed from qty vs minStock)
- Grid + Table views, Export: CSV, Excel, PDF

---

## 4. Bill of Materials (BOM)

- Map raw materials + quantities needed to produce 1 unit of a finished product
- Manage all BOMs in one screen — add, edit, remove entries
- **Feasibility check** before manufacture: per-material available vs required vs shortfall, max producible quantity

---

## 5. Manufacture

- Select product + quantity → system validates all BOM materials
- On confirmation: deducts raw materials atomically, increments finished product stock
- Creates `MANUFACTURE` transactions for every deduction + output
- Returns low-stock alerts for materials that dropped below min stock

**Transaction types:** INWARD, OUTWARD, MANUFACTURE  
**Paginated transaction history** with filters by type, item type, name search

---

## 6. Clients

- CRUD with: name, company, phone, email, address, GST number, status (ACTIVE/INACTIVE)
- Unique email constraint
- Grid + Table views, Export: CSV, Excel, PDF
- Bulk import with duplicate email skip

---

## 7. Dashboard

- **4 tabs:** Real-Time Stock, Low Stock Alerts, Cost/Price Analysis, Recent Issuances
- Stat cards: raw materials, finished products, clients, IoT devices
- Auto-refreshes every 15 seconds
- Manufacture quick-stats: produced today, this month, dispatched
- Cost analysis: raw material total value, finished product total value, potential revenue, top 5 items by value
- Recent transactions + activity log

---

## 8. Civi AI — Decision Intelligence

**Intelligence report (`/intelligence`):**
- Reorder alerts: CRITICAL / HIGH / MEDIUM urgency per raw material
- Manufacture readiness: max producible qty + per-material breakdown per product
- Replenishment plan: suggested reorder quantities + estimated cost
- Velocity analysis: 30-day consumption, daily avg, days of stock remaining, risk level
- AI narrative: 6-section executive summary via Groq LLM (disabled gracefully if no API key)

**Chat (`/intelligence/chat`):**
- Conversational assistant with live inventory context
- Maintains last 8 messages of history
- Powered by Groq SDK

**PDF export:** 6-section report with cover page, KPIs, all analysis sections

---

## 9. Activity Log

- Paginated audit trail of every create/update/delete action
- Covers: raw materials, finished products, clients, IoT devices, users, BOM
- Filter by module, action, username
- Clear all logs (ADMIN only)

---

## 10. IoT Devices

- Register devices: device ID, name, type, location, status, metadata (JSON)
- Status: ONLINE / OFFLINE / MAINTENANCE
- PATCH `/ping` → sets ONLINE + records `lastPing`
- Create/edit/delete: ADMIN only; view/ping: all authenticated users

---

## 11. Reports

- Multi-tab: Raw Materials, Finished Products, Clients, Transaction History
- Date range filter
- Export: CSV, Excel (.xlsx), PDF (server-side, pdfkit)
- Timestamps in `YYYY-MM-DD HH:MM:SS` format across all exports

---

## 12. Security

- **Integrity guard:** verifies env vars + OWNER_SIG HMAC on startup and every request (503 on failure)
- **Rate limiting:** 100 req/15 min (API), 5 req/15 min (auth)
- **Request validation:** blocks Content-Length > 10 MB, scans body for suspicious patterns
- **CORS:** only `FRONTEND_URL` origin allowed
- **JWT:** HS256, 8-hour expiry, payload: user ID, username, role

---

## 13. License System

Trial/license gate is currently **disabled** — the app runs fully licensed.

To re-enable: set `TRIAL_ENABLED=true` and a valid `TRIAL_LICENSE_KEY` in `backend/.env`.

| Key | Plan | Expiry |
|-----|------|--------|
| `Civitas@admin0919` | 1-month | 2026-09-19 |
| `Civitas@admin0219` | 6-month | 2027-02-19 |
| `Civitas@admin0819` | 1-year | 2027-08-19 |
