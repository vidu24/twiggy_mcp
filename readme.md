# Twiggy Genie (`twiggy-mcp`)

Food delivery commerce backend, Streamable HTTP MCP server, and Genie web agent.

The app code lives inside `twiggy_mcp/twiggy_mcp` (the git repo root). Official dataset files were not provided yet, so `data/` holds a deterministic synthetic catalog and `backend/prisma/seed.ts` isolates column mapping inside `mapRestaurant` and `mapDish` for easy swapping later.

> See [progressreadme.md](progressreadme.md) for the full stage-by-stage summary, [PROGRESS.md](PROGRESS.md) for the quick handoff, and [AI_USAGE_LOG.md](AI_USAGE_LOG.md) for AI usage tracking.

## Current Status (through Stage 6)

- **Stage 1 (Done — `ec4aeb4`):** Repo hygiene (`.gitignore`, `backend/.env.example`), Express + TypeScript + **Prisma v6 (`6.19.3`)** scaffold, PostgreSQL schema pushed to Neon, deterministic synthetic dataset (`120` restaurants, `24` closed, `10` prompt-injected, `3,000` dishes, `40` intents), and idempotent seed script.
- **Stage 2 (Done — `82f5a37`):** Auth (`bcryptjs` v3 + `HS256` JWT), reusable Bearer auth middleware (`authenticateBearerHeader`), user profile endpoints, unauthenticated `POST /api/eval/token` contract, demo user seed, and 8/8 passing integration tests.
- **Stage 3 (Done — `236a403`):** M2 Commerce API (`/api/restaurants`, `/api/cart`, `/api/orders`), M5 code-level guardrails (diet/allergen compliance + synonym matching, `> ₹2,000` confirmation, layered read-time prompt-injection sanitizer), geo/ETA helper, restart-safe order lifecycle & atomic confirmation consumption.
- **Stage 4 (Done — `16759da`):** M3 stateless Streamable HTTP MCP server at `/mcp` (`@modelcontextprotocol/sdk` `1.32.3`), exposing the **exact 8 typed tools**, reusing `authenticateBearerHeader` and Stage 3 services, atomic `mutateCartItem` swap helper (verified live in MCP Inspector v2.13.0).
- **Stage 5 (Done — `04c58e3`):** M4 Genie agent (`@google/genai` `2.32.0` + optional OpenAI-compatible fallback) dogfooding `/mcp`, G1 SSE streaming & persisted tool trace (`ChatSession`/`ChatMessage` synced on Neon), code-level confirmation gate, G2 preference memory (`/api/profile/memory`), G3 live order SSE (`/api/orders/:id/stream`), and **35/35 passing tests** + live `smoke:genie`.
- **Stage 6 (Done — ready to commit):** React 19 + Vite 6 + TypeScript + Tailwind CSS v4 web app in `frontend/` (fetch-based SSE streaming, G1 collapsible tool traces, G2 memory card, G3 inline live order cards, safe `SafeText` rendering, demo login buttons, cart/orders/browse workspace, Vercel SPA config).
- **Not yet built:** M6 evals, architecture docs & deployment verification (Stage 7).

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
    agent/                genie.ts, llmClient.ts, confirmationGate.ts, prompts.ts
    app.ts                Express app, middleware, /health, error handler
    index.ts              Env validation & server startup
    config/               env.ts (Zod), db.ts (Prisma singleton)
    guardrails/           dietAllergen.ts, budget.ts, sanitizer.ts
    mcp/                  server.ts (stateless /mcp), tools.ts (8 typed tools)
    middleware/auth.ts    authenticateBearerHeader, requireAuth & optionalAuth
    routes/               authRoutes.ts, commerceRoutes.ts, chatRoutes.ts, evalRoutes.ts
    services/             authService.ts, restaurantService.ts, cartService.ts, orderService.ts, memoryService.ts
    types/express.d.ts    Request.user augmentation (SafeUser)
    utils/                auth.ts, geo.ts
  scripts/
    smokeGenie.ts         Optional live-LLM smoke script (npm run smoke:genie)
  tests/
    agent.test.ts         Stage 5 confirmation gate + agent/SSE/memory tests (10 tests)
    auth.test.ts          Stage 2 integration tests (8 tests)
    commerce.test.ts      Stage 3 integration tests (7 tests)
    guardrails.test.ts    Stage 3 guardrail & geo unit tests (6 tests)
    mcp.test.ts           Stage 4 MCP SDK + raw HTTP tests (4 tests)
data/                     restaurants, dishes, intents (JSON + CSV)
frontend/                 React 19 + Vite 6 + TypeScript + Tailwind v4 app
  src/components/         auth, browse, cart, chat, layout
  src/hooks/              useAuth, useCart, useChatStream, useOrders
  src/services/           api.ts, sse.ts (fetch-based SSE parser)
  src/types/index.ts      API & SSE response types
  vercel.json             SPA rewrite for Vercel deployment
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

## API Endpoints (Stages 2–3)

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| `GET` | `/health` | No | Returns `200 { status: "ok", timestamp }` |
| `POST` | `/api/auth/signup` | No | Returns `201 { token, user }` (omits `passwordHash`, `409` on duplicate email) |
| `POST` | `/api/auth/login` | No | Returns `200 { token, user }` (`401` generic error on invalid credentials) |
| `GET` | `/api/profile` | Bearer | Returns `200 { user }` (fetched fresh from DB) |
| `PATCH` | `/api/profile` | Bearer | Strict Zod schema (`name`, `city`, `address`, `diet`, normalized `allergens`, `budget`); rejects `email`/`isEvalUser` (`400`) |
| `POST` | `/api/eval/token` | No | Evaluator contract: `{ diet, allergens?, city, budget? }` -> `200 { token, user }` (fresh isolated `isEvalUser: true` user per call) |
| `GET` | `/api/restaurants` | Optional | Filtered search (`query`, `city`, `cuisine`, `diet`, `veg`, `maxPrice`, `minRating`, `spiceLevel`, `maxEtaMins`, `isOpen`, `lat`, `lng`, `limit`); always sanitizes descriptions |
| `GET` | `/api/restaurants/:id/menu` | Optional | Sanitized menu with optional filters (`diet`, `maxPrice`, `spiceLevel`, `category`, `onlySafe`) & per-user safety annotations |
| `GET` | `/api/cart` | Bearer | Current cart (`deliveryFee: 0`, `totalAmount === sum(unitPrice * quantity)`), safety & budget status |
| `POST` | `/api/cart/items` | Bearer | Adds dish (`quantity` `1..20`, `replaceCart`); blocks unavailable/closed/cross-restaurant (`409`) and diet/allergen violations (`422`) |
| `PATCH` | `/api/cart/items/:dishId` | Bearer | Updates quantity (`0` removes item & clears restaurant when empty; `1..20` re-verifies safety) |
| `DELETE` | `/api/cart/items/:dishId` | Bearer | Removes item from cart |
| `DELETE` | `/api/cart` | Bearer | Empties cart |
| `POST` | `/api/orders/preview` | Bearer | Re-checks open/available/diet/allergens, computes ETA & `> ₹2,000` flag, saves `OrderConfirmation` snapshot |
| `POST` | `/api/orders` | Bearer | Places order (`201`) using `{ confirmationId, confirmHighValue? }`; checks `> ₹2,000` before consuming confirmation |
| `GET` | `/api/orders` | Bearer | Lists user's orders (lazy elapsed-time progression) |
| `GET` | `/api/orders/:id` | Bearer | Owner-scoped order status (lazy elapsed-time progression) |
| `POST` | `/api/orders/:id/advance` | Bearer | Deterministic single-step forward along `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` |
| `POST` | `/api/orders/:id/cancel` | Bearer | Owner-scoped atomic cancel (allowed in `PLACED` / `ACCEPTED` only) |

Optional env vars (defaults in `src/config/env.ts`): `ORDER_STEP_INTERVAL_MS=15000`, `CONFIRMATION_TTL_MINUTES=5`.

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

## Remote MCP Server (`/mcp`)

Stateless Streamable HTTP endpoint authenticated with the same `Authorization: Bearer <TOKEN>` JWT used by the REST API (`GET`/`DELETE` return `405` in stateless mode; missing/invalid Bearer token returns `401`).

- **Local URL:** `http://localhost:4000/mcp`
- **Exposed tools (exact 8):** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`

### Get a test Bearer token

```powershell
curl.exe -s -X POST http://localhost:4000/api/eval/token -H "Content-Type: application/json" -d '{\"diet\":\"veg\",\"allergens\":[\"Peanuts\"],\"city\":\"Bengaluru\",\"budget\":500}'
```

Copy the `token` field from the JSON response.

### Test in MCP Inspector

1. Start the backend (`npm run dev` inside `backend/`).
2. In another terminal, launch MCP Inspector:
   ```powershell
   npx @modelcontextprotocol/inspector
   ```
3. In the Inspector UI:
   - **Transport Type:** `Streamable HTTP`
   - **URL:** `http://localhost:4000/mcp`
   - **Headers / Authentication:** add header `Authorization` with value `Bearer <TOKEN>`
   - Click **Connect**, then open **Tools → List Tools** to confirm exactly the 8 tools above appear, and run `search_restaurants` / `get_menu` / `add_to_cart` / `view_cart` / `preview_order` / `place_order` / `track_order` / `cancel_order`.

## Genie Agent, SSE Streaming & Memory (Stage 5)

The Genie agent runs through the exact same `/mcp` Streamable HTTP endpoint using `@modelcontextprotocol/sdk` (`Client` + `StreamableHTTPClientTransport`) with the authenticated user's Bearer token.

### Optional LLM Env Vars (`backend/.env`)

LLM vars are optional at process boot (`POST /api/chat` returns `503 LLM_NOT_CONFIGURED` until a key is set):

```env
LLM_PROVIDER=gemini
GEMINI_API_KEY="your-google-ai-studio-key"
GEMINI_MODEL="gemini-3.8-flash"   # Free-tier alternatives: gemini-3.5-flash-lite, gemini-4-hydrogen
# Optional OpenAI-compatible fallback (Groq / OpenRouter):
# LLM_PROVIDER=openai_compatible
# LLM_API_KEY="your-api-key"
# LLM_BASE_URL="https://api.groq.com/openai/v1"
# LLM_MODEL="openai/gpt-oss-120b"  # Or qwen/qwen3.8-27b
# AGENT_MAX_STEPS=8
```

### Stage 5 Endpoints & SSE Events

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| `POST` | `/api/chat` | Bearer | Body `{ message, sessionId? }`. Streams SSE events: `session`, `status`, `tool_call`, `tool_result`, `cart_updated`, `token`, `done`, `error` |
| `GET` | `/api/chat/sessions` | Bearer | Lists user's chat sessions (newest first) |
| `GET` | `/api/chat/sessions/:id` | Bearer | Loads owner-scoped session + persisted messages (`toolCallsJson`, `usageJson`) |
| `DELETE` | `/api/chat/sessions/:id` | Bearer | Deletes owner-scoped session |
| `GET` | `/api/profile/memory` | Bearer | G2 preference memory re-checked against current diet/allergens/open status |
| `GET` | `/api/orders/:id/stream` | Bearer | G3 live order status SSE (`order_status` + `: keepalive`, auto-closes at `DELIVERED`/`CANCELLED`) |

Optional live-LLM smoke check (once `GEMINI_API_KEY` is added to `backend/.env`):

```powershell
cd backend
npm run smoke:genie
```

## Frontend Web App (Stage 6)

See [frontend/README.md](frontend/README.md) for Vercel deployment details.

### Run Backend + Frontend Together Locally

**Terminal 1 — Backend (`http://localhost:4000`):**
```powershell
cd "c:\Users\lenovo\OneDrive\Documents\sem folders\twiggy_mcp\twiggy_mcp\backend"
npm run dev
```

**Terminal 2 — Frontend (`http://localhost:5173`):**
```powershell
cd "c:\Users\lenovo\OneDrive\Documents\sem folders\twiggy_mcp\twiggy_mcp\frontend"
Copy-Item .env.example .env   # sets VITE_API_BASE_URL=http://localhost:4000
npm install
npm run dev
```

Open `http://localhost:5173`, click one of the **Try Demo Accounts** buttons (`veg.demo@twiggy.local` or `nonveg.demo@twiggy.local`), and try:
1. Searching/ordering via Genie (watch live **MCP Tool Trace** cards expand and the **Cart** update via `cart_updated` SSE).
2. Confirming with **Yes, place order** (or replying `"yes"`) and watching **G3 live order status** stream both into the **Orders** tracker and inline in chat.
3. Inspecting `rest_002` in **Browse** to see the sanitized description + `Prompt injection sanitized` shield badge and blocked peanut-trap dishes.

## Next

**Stage 7:** M6 Evals, docs/architecture write-up, Render + Vercel deployment, and final verification.
