# EIM IMS — Frontend

Next.js 14 App Router, TypeScript, Tailwind CSS.

## Setup

```bash
cp .env.local.example .env.local   # sets NEXT_PUBLIC_API_URL=http://localhost:4000
npm install
npm run dev                        # http://localhost:3000
```

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Dev server at :3000 |
| `npm run build` | Production build |
| `npm run start` | Serve production build |
| `npm run lint` | ESLint |

## Environment Variables

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_API_URL` | Backend base URL (`http://localhost:4000` locally, Railway URL in production) |

All `/api/*` calls are proxied to the backend via `next.config.js` rewrites — no CORS issues.

## Project Structure

```
app/                      Next.js App Router pages
  layout.tsx              Root layout — theme init, Footer
  page.tsx                Dashboard (4 tabs, auto-refresh 15s)
  login/                  Login page
  raw-materials/          Raw materials CRUD
  finished-products/      Finished products + manufacture
  bom/                    Bill of Materials management
  clients/                Client CRUD
  iot-devices/            IoT device registry
  intelligence/           Civi AI report
  intelligence/chat/      Civi AI chat
  admin/                  User management (ADMIN only)
  notifications/          Stock alert list
  reports/                Multi-tab reports + exports

components/
  AppShell.tsx            Auth guard + layout wrapper
  Header.tsx              Top nav — theme toggle, bell, user menu
  Sidebar.tsx             Collapsible nav sidebar
  Footer.tsx              Branded footer
  CiviAIIcon.tsx          Animated AI icon
  ui/StatCard.tsx         Dashboard stat card

lib/
  api.ts                  All API calls, typed, auth-aware
  permissions.ts          Role-based permission hooks
  notifications.ts        Stock alert fetch + session cache
  useInactivityTimeout.ts Auto-logout after inactivity
  useTrialStatus.ts       License expiry hook

types/
  index.ts                All shared TypeScript interfaces
```

## Routes

| Route | Access |
|-------|--------|
| `/` | All authenticated |
| `/login` | Public |
| `/raw-materials` | All (edit: EDITOR+) |
| `/finished-products` | All (edit: EDITOR+) |
| `/bom` | EDITOR+ |
| `/clients` | All (edit: EDITOR+) |
| `/iot-devices` | All (manage: ADMIN) |
| `/intelligence` | All |
| `/intelligence/chat` | All |
| `/admin` | ADMIN only |
| `/notifications` | All |
| `/reports` | All |

## Auth Flow

1. `POST /api/auth/login` → JWT stored in `localStorage` as `s2r2_token`
2. `AppShell` checks `isLoggedIn()` on every route — redirects to `/login` if missing
3. All `lib/api.ts` calls attach `Authorization: Bearer <token>` automatically
4. 401 response → clears token → redirects to `/login`
5. Inactivity timeout (15 min) → auto-logout

## Dark Mode

Toggled via the sun/moon button in the Header.  
Stored as `s2r2_theme` in `localStorage`, applied as `dark` class on `<html>`.
