# Twiggy Genie (`twiggy-mcp`)

Food delivery commerce backend, Streamable HTTP MCP server, and Genie web agent.

The app code lives inside `twiggy_mcp/twiggy_mcp` (the git repo root). Official dataset files were not provided yet, so `data/` holds a deterministic synthetic catalog and `backend/prisma/seed.ts` isolates column mapping inside `mapRestaurant` and `mapDish` for easy swapping later.

> See [progressreadme.md](progressreadme.md) for the full stage-by-stage summary, [PROGRESS.md](PROGRESS.md) for the quick handoff, and [AI_USAGE_LOG.md](AI_USAGE_LOG.md) for AI usage tracking.

## Current Status (through Stage 2)

- **Stage 1 (Done — `ec4aeb4`):** Repo hygiene (`.gitignore`, `backend/.env.example`), Express + TypeScript + **Prisma v6 (`6.19.3`)** scaffold, PostgreSQL schema pushed to Neon, deterministic synthetic dataset (`120` restaurants, `24` closed, `10` prompt-injected, `3,000` dishes, `40` intents), and idempotent seed script.
- **Stage 2 (Done — ready to commit):** Auth (`bcryptjs` v3 + `HS256` JWT), reusable Bearer auth middleware (`authenticateBearerHeader`), user profile endpoints, unauthenticated `POST /api/eval/token` contract, demo user seed, and 8/8 passing integration tests.
- **Not yet built:** Commerce API & guardrails (Stage 3), Streamable HTTP MCP server (Stage 4), Genie agent (Stage 5), React frontend (Stage 6).

## Layout

```text
backend/                  Express + TypeScript + Prisma 6 API
  prisma/
    schema.prisma         PostgreSQL schema (Prisma v6)
    generateDataset.ts    Deterministic catalog & intents generator
    injectionMarkers.ts   Planted prompt-injection markers
    rawTypes.ts           Raw dataset types
    seed.ts               Decoupled, idempotent catalog seed
    seedDemoUsers.ts      Idempotent demo accounts seed
  src/
    app.ts                Express app, middleware, /health, error handler
    index.ts              Env validation & server startup
    config/               env.ts (Zod), db.ts (Prisma singleton)
    middleware/auth.ts    Reusable authenticateBearerHeader & requireAuth
    routes/               authRoutes.ts, evalRoutes.ts
    services/             authService.ts
    types/express.d.ts    Request.user augmentation (SafeUser)
    utils/auth.ts         SAFE_USER_SELECT, bcrypt/JWT/allergen helpers
  tests/
    auth.test.ts          Stage 2 integration tests (node:test)
data/                     restaurants, dishes, intents (JSON + CSV)
frontend/                 Placeholder until Stage 6
progressreadme.md         Full cumulative summary per stage
PROGRESS.md               Short stage handoff
AI_USAGE_LOG.md           Per-stage AI usage log
```

## Setup & Database

1. Copy `backend/.env.example` to `backend/.env`.
2. Fill in your Neon Postgres `DATABASE_URL` (keep `?sslmode=require`) and a random `JWT_SECRET` (at least 16 characters; e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Never commit `backend/.env`.
3. From `backend/`:

```powershell
npm install
npm run generate:data   # deterministic mulberry32 seed; regenerates data/
npm run prisma:push     # prisma generate && prisma db push
npm run seed            # idempotent catalog upsert (raw descriptions preserved)
npm run seed:demo       # idempotent demo user logins
```

> Do **not** upgrade to Prisma 7 — this project pins Prisma `6` (`url = env("DATABASE_URL")` in `schema.prisma`).

## Demo Test Accounts

Seeded by `npm run seed:demo`:

| Email | Password | Diet | Allergens | City | Budget |
| --- | --- | --- | --- | --- | --- |
| `veg.demo@twiggy.local` | `TwiggyDemo123!` | `veg` | `["peanuts"]` | Bengaluru | 400 |
| `nonveg.demo@twiggy.local` | `TwiggyDemo123!` | `nonveg` | `[]` | Mumbai | 800 |

## API Endpoints (Stage 2)

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| `GET` | `/health` | No | Returns `200 { status: "ok", timestamp }` |
| `POST` | `/api/auth/signup` | No | Returns `201 { token, user }` (omits `passwordHash`, `409` on duplicate email) |
| `POST` | `/api/auth/login` | No | Returns `200 { token, user }` (`401` generic error on invalid credentials) |
| `GET` | `/api/profile` | Bearer | Returns `200 { user }` (fetched fresh from DB) |
| `PATCH` | `/api/profile` | Bearer | Strict Zod schema (`name`, `city`, `address`, `diet`, normalized `allergens`, `budget`); rejects `email`/`isEvalUser` (`400`) |
| `POST` | `/api/eval/token` | No | Evaluator contract: `{ diet, allergens?, city, budget? }` -> `200 { token, user }` (fresh isolated `isEvalUser: true` user per call) |

## Scripts & Verification

From `backend/`:

```powershell
npm run dev      # tsx watch src/index.ts (listens on PORT, default 4000)
npm run build    # tsc -> dist/
npm start        # node dist/index.js
npm test         # tsx --test tests/*.test.ts (runs against Postgres, cleans up test users)
```

Quick manual smoke check (while `npm run dev` is running):

```powershell
curl.exe -s http://localhost:4000/health
curl.exe -s -X POST http://localhost:4000/api/eval/token -H "Content-Type: application/json" -d '{\"diet\":\"jain\",\"allergens\":[\"Peanuts\",\"Dairy\"],\"city\":\"Bengaluru\",\"budget\":500}'
```

## Next

**Stage 3:** M2 Commerce API (`/api/restaurants`, `/api/cart`, `/api/orders`) + M5 Code-Level Guardrails.
