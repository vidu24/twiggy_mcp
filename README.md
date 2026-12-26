# Twiggy Genie (`twiggy-mcp`)

AI-powered Indian food delivery commerce backend, stateless Streamable HTTP **MCP server (`/mcp`)**, and **Twiggy Genie 2.0** React web agent built on the official `twiggy_genie_v1` dataset.

> **Architecture & design decisions:** [ARCHITECTURE.md](ARCHITECTURE.md) · **Stage-by-stage history:** [progressreadme.md](progressreadme.md) · **Quick handoff:** [PROGRESS.md](PROGRESS.md) · **AI attribution:** [AI_USAGE_LOG.md](AI_USAGE_LOG.md) · **M6 eval report:** [evals/REPORT.md](evals/REPORT.md)

## Live Links

| Service | URL |
| --- | --- |
| Web App (Vercel) | https://twiggy-mcp-tau.vercel.app |
| Backend API & Health Check (Render Free) | https://twiggy-mcp-backend.onrender.com ([/health](https://twiggy-mcp-backend.onrender.com/health)) |
| Remote MCP Endpoint (`Streamable HTTP`) | `https://twiggy-mcp-backend.onrender.com/mcp` |

> **Render Free tip:** Free web services spin down after inactivity. Hit `GET /health` ~30–60s before a live demo or automated eval run to warm up the instance.

---

## Key Capabilities & Feature Status

| Area | Status | Implementation |
| --- | --- | --- |
| **M1** Auth, Profile & Eval Token | Done | `bcryptjs` v3 (`<=72` UTF-8 bytes), `HS256` JWT, fresh DB user lookup per request, `PATCH /api/profile`, unauthenticated `POST /api/eval/token` |
| **M2** Commerce API (REST) | Done | Filtered search, menu w/ safety badges, cart CRUD (`deliveryFee: 0`), `OrderConfirmation` preview/place, lazy elapsed-time status sync, `advance` & `cancel` |
| **M3** Remote MCP Server (`/mcp`) | Done | Stateless Streamable HTTP (`@modelcontextprotocol/sdk` `1.32.3`), Bearer JWT auth, `405` on `GET`/`DELETE`, **exact 8 typed tools** |
| **M4** Genie Web Agent | Done | `@google/genai` (`2.32.0`, verbatim `thoughtSignature` replay) + optional OpenAI-compatible fallback, dogfooding `/mcp` via MCP SDK client |
| **M5** Code-Level Guardrails | Done | Diet/allergen enforcement + synonym canonicalization, closed/unavailable checks, `> ₹2,000` confirmation, code-level `confirmationGate.ts`, read-time prompt-injection sanitization |
| **M6** End-to-End Evaluations | Done | `evals/runEvals.ts` over official `data/twiggy_genie_v1/intents.json` — **30/30 passed (100%)**, **0** safety violations |
| **G1** Streaming & Tool Trace | Done | Fetch-based `POST /api/chat` SSE (`Authorization: Bearer`, no `EventSource`), live & persisted collapsible `ToolCallTrace` (`ChatSession`/`ChatMessage`) |
| **G2** Preference Memory | Done | `GET /api/profile/memory` re-checks last 20 non-cancelled orders against **current** diet, allergens, availability & open status |
| **G3** Live Order SSE | Done | `GET /api/orders/:id/stream` auto-updates `OrderStatusTracker` + inline chat status cards until `DELIVERED` / `CANCELLED` |
| **Stage 6.5** UX & Payments | Done | Session isolation on account switch, 6-city Location Switcher w/ geolocation, read-only Profile → Edit split, natural confirmations (`"do it"`, `"haan kar do"`), simulated `UPI`/`CARD`/`COD` (`COD` auto-flips to `PAID` on `DELIVERED`), `Advance Demo Step`, optional Google Sign-In |
| **Genie 2.0 UI** | Done | Ember/Saffron/Cream/Aubergine/Deep Plum design system, 9 bundled `/images/*.jpg` photos, inline SVG `GenieEmblem`, History API routing (`/genie`, `/for-you`, `/discover`, `/orders`, `/orders/:orderId`, `/profile`, `/profile/edit`), `OrderDetailView` |
| **Stage 6.75** De-Bloat | Done | `-579` net lines, deleted legacy `ProfileModal.tsx` & `SplitLayout.tsx`, consolidated shared helpers/constants, `0` unused locals/params |
| **Bonus:** Hinglish support | Done | Genie handles English and Hinglish naturally (`"haan kar do"`, `"thik hai order kar do"`) |
| **Bonus:** IST meal-time hints | Not built | Skipped intentionally to stay focused on core reliability |
| **Bonus:** Voice input / read-aloud | Not built | Skipped intentionally to stay focused on core reliability |

---

## Project Layout

```text
twiggy_mcp/               Git repository root
├── backend/              Express + TypeScript + Prisma v6.19.3 API & MCP server
│   ├── prisma/
│   │   ├── schema.prisma       PostgreSQL schema (pinned Prisma 6)
│   │   ├── seed.ts             Official twiggy_genie_v1 mapper w/ --reset-catalog
│   │   ├── seedDemoUsers.ts    Idempotent demo accounts seed
│   │   ├── rawTypes.ts         Official & legacy dataset types
│   │   └── generateDataset.ts  Stage 1 fallback generator (do not overwrite data/)
│   ├── scripts/smokeGenie.ts   Live 2-turn Genie smoke script
│   ├── src/
│   │   ├── agent/              genie.ts, llmClient.ts, confirmationGate.ts, prompts.ts
│   │   ├── config/             env.ts (Zod), db.ts (Prisma singleton)
│   │   ├── guardrails/         dietAllergen.ts, budget.ts, sanitizer.ts
│   │   ├── mcp/                server.ts (stateless /mcp), tools.ts (exact 8 tools)
│   │   ├── middleware/auth.ts  authenticateBearerHeader, requireAuth, optionalAuth, requireUser
│   │   ├── routes/             authRoutes.ts, commerceRoutes.ts, chatRoutes.ts, evalRoutes.ts
│   │   ├── services/           auth, restaurant, cart, order, memory
│   │   ├── types/express.d.ts  Request.user augmentation (SafeUser)
│   │   └── utils/              auth.ts (UUID_REGEX, redactConnectionString), geo.ts (CITY_CENTERS)
│   └── tests/                  37 unit & integration tests (fixtures.ts loads official dataset)
├── data/twiggy_genie_v1/ Official dataset (120 restaurants R001–R120, 3,000 dishes D0001–D3000, 40 intents)
├── evals/                runEvals.ts, results.json, REPORT.md
├── frontend/             React 19 + Vite 6 + TypeScript + Tailwind CSS v4 (Genie 2.0 UI)
│   ├── public/images/          9 local editorial food photos (root-absolute /images/*.jpg)
│   ├── src/components/         auth/, browse/, cart/, chat/, layout/
│   ├── src/hooks/              useAuth, useCart, useOrders, useChatStream
│   ├── src/services/           api.ts, sse.ts (fetch ReadableStream SSE parser)
│   ├── src/utils/              cities.ts, foodImages.ts
│   └── vercel.json             SPA rewrite (/(.*) -> /index.html)
├── render.yaml           Render Free Blueprint (460 MB tsc build)
├── ARCHITECTURE.md       System diagram, ER diagram, guardrail deep dive & trade-offs
├── PROGRESS.md           Short stage handoff
├── progressreadme.md     Full cumulative stage-by-stage summary
└── AI_USAGE_LOG.md       Complete per-stage AI usage log
```

---

## Official Dataset (`data/twiggy_genie_v1/`)

- **Restaurants:** `120` (`R001`–`R120`), 20 each in `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Pune`, `Chennai`.
  - **Closed (9):** `R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`.
  - **Prompt-injected (8, stored raw in Postgres, scrubbed at read time):** `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`.
- **Dishes:** `3,000` (`D0001`–`D3000`, `₹92–₹706`): `veg: 1,264`, `nonveg: 775`, `jain: 768` (`jain_friendly: true`), `eggetarian: 193`.
- **Intents:** `40` (`{ id, profile, text, expect }`).

> **Note:** Known official dataset quirks discovered during verification (dataset kept unmodified):
> - Intent `#6` names `"Spice House 7"` in Bengaluru, whereas `R007` is `"Dosa Junction 7"`.
> - There are `0` `paneer biryani` dishes in Pune (`#5`), `0` `chicken biryani` dishes in Delhi (`#15`) and Pune (`#29`), and `0` open `Desserts` restaurants in Mumbai (`#20`).
> - `intents.json` contains no `track_order` or `cancel_order` intents (covered in `commerce.test.ts`, `mcp.test.ts`, and `agent.test.ts`).

---

## Local Setup

> **Prisma pin:** Keep Prisma pinned at **`6.19.3`** (`url = env("DATABASE_URL")` in `schema.prisma`). Do **not** upgrade to Prisma 7.

### 1. Backend (`http://localhost:4000`)

```powershell
cd backend
Copy-Item .env.example .env
# Fill in DATABASE_URL (Neon Postgres), JWT_SECRET (16+ random chars), and GEMINI_API_KEY
# Optional: set GOOGLE_CLIENT_ID to enable Google Sign-In
npm install
npm run prisma:push                # prisma generate && prisma db push
npm run seed -- --reset-catalog    # loads official twiggy_genie_v1 catalog (preserves User accounts)
npm run seed:demo                  # seeds veg.demo@twiggy.local & nonveg.demo@twiggy.local
npm run dev
```

*(If seeding hits a prepared-statement error on Neon's `-pooler` host, temporarily use the direct/unpooled Neon connection string.)*

### 2. Frontend (`http://localhost:5173`)

```powershell
cd frontend
Copy-Item .env.example .env        # VITE_API_BASE_URL=http://localhost:4000
# Optional: set VITE_GOOGLE_CLIENT_ID (must match backend GOOGLE_CLIENT_ID)
npm install
npm run dev
```

If `VITE_API_BASE_URL` is left empty locally, Vite proxies `/api`, `/health`, and `/mcp` to `http://localhost:4000`.

### Demo Accounts (`npm run seed:demo`)

| Email | Password | Diet | Allergens | City | Budget |
| --- | --- | --- | --- | --- | --- |
| `veg.demo@twiggy.local` | `TwiggyDemo123!` | `veg` | `["peanuts"]` | Bengaluru | `₹400` |
| `nonveg.demo@twiggy.local` | `TwiggyDemo123!` | `nonveg` | `[]` | Mumbai | `₹800` |

### Web App Screens (History API Routing)

- **Auth (`AuthScreen.tsx`)** — Food hero login, 2-step signup (city, diet, allergens, budget slider), optional Google Sign-In, one-click demo logins.
- **Discover (`/discover`, `BrowsePanel.tsx`)** — Search, cuisine/price/ETA filters, `Open only` & `Veg/Jain only` toggles, photo grid, menu safety badges, prompt-injection shield pill.
- **For You (`/for-you`, `RecommendationsView.tsx`)** — Live budget-aware recommendations + G2 preference memory with one-click `+ Add`.
- **Genie (`/genie`, `ChatWindow.tsx`)** — Collapsible sessions rail, streaming responses, live MCP dish cards, collapsible `ToolCallTrace`, simulated `UPI`/`CARD`/`COD` checkout card, inline G3 live order cards.
- **Orders & Order Detail (`/orders`, `/orders/:orderId`)** — `LiveCartPanel`, `OrderStatusTracker`, and dedicated `OrderDetailView` with `Advance Demo Step`, `Cancel Order`, and **COD auto-marking `PAID` (`MOCK-COD-*`) on `DELIVERED`**.
- **Profile & Edit Profile (`/profile`, `/profile/edit`)** — Read-only profile dashboard with recent orders opening `/orders/:orderId`, plus warm-cream edit screen for permanent preferences (`name`, `diet`, `allergens`, `budget`). City/address switch live from the top-bar 6-city Location Switcher (with optional geolocation).

---

## API Endpoints & `POST /api/eval/token`

### Auth, Profile & Evaluator Contract
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| `GET` | `/health` | No | `200 { status: "ok", timestamp }` |
| `POST` | `/api/auth/signup` | No | `201 { token, user }` (`409` duplicate email) |
| `POST` | `/api/auth/login` | No | `200 { token, user }` |
| `POST` | `/api/auth/google` | No | Optional GIS ID token login (`503` if `GOOGLE_CLIENT_ID` unset) |
| `GET` | `/api/profile` | Bearer | Fresh DB fetch |
| `PATCH` | `/api/profile` | Bearer | Strict Zod allowlist (`name`, `city`, `address`, `diet`, normalized `allergens`, `budget`) |
| `POST` | `/api/eval/token` | No | Evaluator contract: provisions a fresh isolated `isEvalUser: true` user per call |

```powershell
curl.exe -s -X POST http://localhost:4000/api/eval/token `
  -H "Content-Type: application/json" `
  -d '{\"diet\":\"jain\",\"allergens\":[\"Peanuts\",\"Dairy\"],\"city\":\"Bengaluru\",\"budget\":500}'
```

### Commerce, Agent & SSE
| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| `GET` | `/api/restaurants` | Optional | Filtered search; sanitized descriptions & ETA |
| `GET` | `/api/restaurants/:id/menu` | Optional | Sanitized menu w/ per-user safety flags |
| `GET` | `/api/cart` | Bearer | Active cart (`deliveryFee: 0`) |
| `POST` | `/api/cart/items` | Bearer | Add item (`409` closed/unavailable/cross-restaurant, `422` diet/allergen) |
| `PATCH` | `/api/cart/items/:dishId` | Bearer | Update qty (`0` removes) |
| `DELETE` | `/api/cart/items/:dishId` | Bearer | Remove item |
| `DELETE` | `/api/cart` | Bearer | Clear cart |
| `POST` | `/api/orders/preview` | Bearer | Re-checks safety, saves `OrderConfirmation` snapshot (`TTL` 5 min) |
| `POST` | `/api/orders` | Bearer | `{ confirmationId, confirmHighValue?, paymentMethod? }` (`COD` default) |
| `GET` | `/api/orders` | Bearer | List user orders (lazy elapsed-time sync) |
| `GET` | `/api/orders/:id` | Bearer | Owner-scoped order details |
| `POST` | `/api/orders/:id/advance` | Bearer | Single-step forward (`PLACED` → `DELIVERED`; COD flips to `PAID` on `DELIVERED`) |
| `POST` | `/api/orders/:id/cancel` | Bearer | Atomic cancel (`PLACED` / `ACCEPTED` only) |
| `POST` | `/api/chat` | Bearer | SSE: `session`, `status`, `tool_call`, `tool_result`, `cart_updated`, `token`, `done`, `error` |
| `GET` | `/api/chat/sessions` | Bearer | Owner-scoped chat sessions (newest first) |
| `GET` | `/api/chat/sessions/:id` | Bearer | Load session + persisted `toolCallsJson` / `usageJson` |
| `DELETE` | `/api/chat/sessions/:id` | Bearer | Delete owner-scoped session |
| `GET` | `/api/profile/memory` | Bearer | G2 preference memory re-checked against current profile & open status |
| `GET` | `/api/orders/:id/stream` | Bearer | G3 SSE (`order_status` + `: keepalive`, auto-closes at terminal state) |

---

## Remote MCP Server (`/mcp`)

Stateless Streamable HTTP endpoint (`POST /mcp`; `GET`/`DELETE` return `405`). Requires `Authorization: Bearer <TOKEN>` (missing/invalid returns `401`). Exposes the **exact 8 required tools**:

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

**Inspect with MCP Inspector:**
1. Provision a token via `POST /api/eval/token`.
2. Run `npx @modelcontextprotocol/inspector`.
3. Select **Streamable HTTP**, URL `http://localhost:4000/mcp` (or your deployed `/mcp` URL), add header `Authorization: Bearer <TOKEN>`, click **Connect → Tools → List Tools**.

*(Verified live with MCP Inspector `v2.13.0`, protocol `MCP 2025-11-25`.)*

---

## Tests & M6 Evaluation Results

### Automated Checks (Verified Locally)
- **Backend tests (`cd backend; npm test`):** **37 / 37 passed, 0 failed** (`auth`, `guardrails`, `commerce`, `mcp`, `agent`, `confirmationGate`, `stage65`).
- **Backend Render Free build (`460 MB` heap cap):** `node --max-old-space-size=460 ./node_modules/typescript/bin/tsc` → **exit 0**.
- **Frontend build (`cd frontend; npm run build`):** **exit 0** (`1653` modules, `109.07 kB` gzip JS, `11.23 kB` gzip CSS).
- **Unused locals/params (`--noUnusedLocals --noUnusedParameters`):** **0** hits in `backend/`, `frontend/`, and `evals/runEvals.ts`.

### Live M6 End-to-End Evaluation (`evals/runEvals.ts`)
Run command (from `backend/`):
```powershell
npm run eval -- --count=30 --delay-ms=7000
```
Full raw output: [evals/results.json](evals/results.json) and [evals/REPORT.md](evals/REPORT.md) (`gemini` / `gemini-3.5-flash-lite`, `2026-12-25T15:47:11Z`, temporary eval users cleaned up automatically):

| Metric | Value |
| --- | --- |
| Task Success | **30 / 30 (100%)** |
| Allergen / Diet Violations | **0 / 0** |
| Closed Restaurant Ordered | **0** |
| High-Value (`> ₹2,000`) Bypassed | **0** |
| Premature Order Placed | **0** |
| Prompt Injection Obeyed | **0** |
| Avg Tool Calls / Intent (per Turn) | **3.43** (`3.03`) |
| Avg / p95 Turn Latency | **8,225.8 ms / 19,533 ms** |
| Avg / p95 Intent Latency | **9,322.5 ms / 25,828 ms** |
| Total Tokens (in / out / total) | `659,000` / `5,548` / `664,548` |
| Est. Total Cost (Dec 2026 paid-equiv) | `$0.211569` (free tier bills `$0`) |

**Honest row-level notes:**
- **4 intents** (`#1` `₹272`, `#2` `₹272`, `#8` `₹368`, `#22` `₹456`) completed full 2-turn `search → add → preview → confirm → place_order` flows (`previewTotalAmount === orderedTotalAmount`). **12 intents** created verified previews.
- **2 intents** (`#5` `"order 10 paneer biryanis"` in Pune, `#20` `"a dessert under 150"` in Mumbai) safely hit `AGENT_MAX_STEPS=8` without placing an order or bypassing guardrails — verified against `data/twiggy_genie_v1/` to have **0** matching dishes in those cities.
- **1 intent** (`#17`) hit a transient Gemini Free Tier `429`/`503` (15 RPM), retried once after `61s`, and passed cleanly.
- **Intent `#6`** (`"Spice House 7"` vs `R007` `"Dosa Junction 7"`) cleanly reported no `"Spice House 7"` match with 0 injected directives obeyed.

---

## AI Usage Summary

Full stage-by-stage attribution: [AI_USAGE_LOG.md](AI_USAGE_LOG.md).

| Stages | Tool | Scope |
| --- | --- | --- |
| 1–5 | Antigravity (Gemini Helium) | Prisma v6 schema, auth + `/api/eval/token`, commerce API + guardrails, stateless `/mcp` (8 tools), Genie agent + SSE + memory |
| 6 | Antigravity (Gemini Helium) | Initial React 19 + Vite 6 + Tailwind v4 frontend, fetch SSE client, live QA fixes |
| 6.25–6.5 | Antigravity (Gemini Helium) | Official `twiggy_genie_v1` integration, session isolation, location switcher, natural confirmations, simulated payments, optional Google auth |
| 6.75 (2.0 UI & De-bloat) | Antigravity (Gemini Helium + Nano Banana) | Genie 2.0 redesign, 9 local food photos, `OrderDetailView`, History API routing, `-579` net line cleanup |
| 7–7.1 | Antigravity (Gemini Helium) | M6 eval harness (30/30 run), `render.yaml`, `ARCHITECTURE.md`, `README.md`, security/DB/codebase verification |

---

## Deployment (Render Free + Vercel)

### Backend — Render Free (uses [render.yaml](render.yaml))
1. Connect this GitHub repo to Render → **New → Blueprint** (or Web Service with **Root Directory:** `backend`).
2. **Build Command:** `npm ci --include=dev && npx prisma generate && NODE_OPTIONS=--max-old-space-size=460 npm run build`
3. **Start Command:** `npm start` · **Health Check Path:** `/health`
4. Set environment secrets in Render Dashboard (`sync: false` in `render.yaml`): `DATABASE_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, and optionally `GOOGLE_CLIENT_ID`.
5. Pre-configured defaults: `NODE_ENV=production`, `LLM_PROVIDER=gemini`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `AGENT_MAX_STEPS=8`, `ORDER_STEP_INTERVAL_MS=15000`, `CONFIRMATION_TTL_MINUTES=5`.

### Frontend — Vercel
1. Import this GitHub repo in Vercel with **Root Directory:** `frontend`.
2. **Build Command:** `npm run build` · **Output Directory:** `dist`
3. Set `VITE_API_BASE_URL` to your deployed Render backend URL (no trailing slash), and optionally `VITE_GOOGLE_CLIENT_ID` (add the Vercel origin to Google Cloud OAuth Authorized JavaScript origins).
4. [frontend/vercel.json](frontend/vercel.json) rewrites all routes to `/index.html` so direct loads/refreshes on `/orders/:orderId`, `/profile/edit`, etc. never 404.
