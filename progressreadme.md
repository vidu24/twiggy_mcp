# Twiggy Genie (`twiggy-mcp`) — Stage Progress Summary

Detailed, cumulative summary updated after every stage. For the short IDE handoff check `PROGRESS.md`; for AI attribution check `AI_USAGE_LOG.md`; for setup and usage check `readme.md`.

## Stage Overview

| Stage | Scope | Status | Git Checkpoint |
| --- | --- | --- | --- |
| 1 | Repo hygiene, backend init (Prisma v6), synthetic dataset, schema & seed | Completed | `ec4aeb4` |
| 2 | M1 Auth, User Profile, `POST /api/eval/token`, demo seed & integration tests | Completed | `82f5a37` |
| 3 | M2 Commerce API + M5 Code-Level Guardrails | Completed | `236a403` |
| 4 | Streamable HTTP MCP Server (`/mcp`, exact 8 tools) | Completed | Ready to commit |
| 5 | Genie Web Agent | Pending | — |
| 6 | Frontend (React + Vite + Tailwind) | Pending | — |
| 7 | End-to-end hardening, deployment & final verification | Pending | — |

---

## Stage 1 — Repo Hygiene, Backend Init, Synthetic Dataset, Prisma v6 Schema & Seed

**Status:** Completed (`ec4aeb4`) — `2026-12-21`

### Summary
- Established repo hygiene (`.gitignore` ignoring `node_modules/`, `.env`, `.env.*`, `dist/`, `build/`, `*.log`, `.DS_Store`, `coverage/`, while keeping `.env.example`). No real `.env` file is tracked.
- Initialized `backend/` with Node.js, Express, TypeScript (strict), Zod, and **Prisma v6 (`6.19.3`)** using `url = env("DATABASE_URL")` (pinned away from Prisma 7 breaking changes).
- Created PostgreSQL schema (`backend/prisma/schema.prisma`) with enums (`Diet`, `SpiceLevel`, `OrderStatus`) and models (`User`, `Restaurant`, `Dish`, `Cart`, `CartItem`, `OrderConfirmation`, `Order`, `OrderItem`) including relations, cascades, unique constraints, and indexes.
- Added validated environment config (`backend/src/config/env.ts`) and singleton Prisma client (`backend/src/config/db.ts`).
- Built deterministic synthetic dataset generator (`backend/prisma/generateDataset.ts`, fixed `mulberry32` seed) outputting JSON + CSV into `data/`:
  - **120 restaurants** (20 each in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune), including `Meghana's Kitchen` (`rest_001`, open, Bengaluru).
  - **24 closed restaurants** (4 per city).
  - **10 open restaurants with raw prompt-injection descriptions** (sanitization intentionally deferred to Stage 3).
  - **3,000 dishes** (25 per restaurant), prices `₹90–₹2,400`, all 4 diets (`veg`: 1680, `nonveg`: 840, `eggetarian`: 240, `jain`: 240), all 4 spice levels, all 8 allergens (`dairy`, `eggs`, `gluten`, `peanuts`, `sesame`, `shellfish`, `soy`, `tree_nuts`), peanut-trap + safe spicy veg pairs under `₹300` in every city, and non-Jain veg vs `jainFriendly` dishes.
  - **40 sample intents** (`data/intents.json`) covering filtered ordering, multi-turn cart edits, ambiguity, allergen/diet traps, high-value confirmation (`> ₹2,000`), closed restaurants, prompt injections, `track_order`, and `cancel_order`.
- Built idempotent, decoupled seed script (`backend/prisma/seed.ts`) with `mapRestaurant` / `mapDish` mappers for easy official-dataset swaps later, and added `import "dotenv/config"` so `npm run seed` loads `backend/.env`.
- Added placeholder `frontend/README.md`, `PROGRESS.md`, and `AI_USAGE_LOG.md`.

### Key Files
- `.gitignore`, `PROGRESS.md`, `AI_USAGE_LOG.md`, `readme.md`, `frontend/README.md`
- `backend/.env.example`, `backend/package.json`, `backend/tsconfig.json`
- `backend/prisma/schema.prisma`, `backend/prisma/generateDataset.ts`, `backend/prisma/injectionMarkers.ts`, `backend/prisma/rawTypes.ts`, `backend/prisma/seed.ts`
- `backend/src/config/env.ts`, `backend/src/config/db.ts`, `backend/src/index.ts`
- `data/restaurants.json`, `data/restaurants.csv`, `data/dishes.json`, `data/dishes.csv`, `data/intents.json`

### Verification
- `git check-ignore -v` confirmed `.env`, `dist/`, and `node_modules/` ignored and `.env.example` tracked.
- `npm run generate:data` run twice produced identical SHA-256 hashes across all 5 files; CSV round-trip parsing verified.
- `npx prisma generate`, `npx prisma validate`, `npm run build`, and strict `tsc --noEmit` on `prisma/*.ts` passed.
- Pushed schema to Neon Postgres (`npm run prisma:push`, `2.68s`) and seeded (`npm run seed`: `120` restaurants, `24` closed, `10` injected, `3,000` dishes).

### Notes
- Minor dataset note: in `generateDataset.ts`, `intent_10` requests swapping paneer for something less spicy while `Paneer Butter Masala` has `spiceLevel: "mild"` (harmless for Stage 1).

---

## Stage 2 — M1 Auth, User Profile, `POST /api/eval/token` & Integration Tests

**Status:** Completed (`82f5a37`) — `2026-12-21`

### Summary
- Installed runtime `bcryptjs` (`3.0.3`, ships own types — no `@types/bcryptjs`) and `jsonwebtoken` (`9.0.3`), plus dev `@types/jsonwebtoken`. Prisma stayed pinned at `6.19.3`.
- Added `seed:demo` (`tsx prisma/seedDemoUsers.ts`) and `test` (`tsx --test tests/*.test.ts`) scripts to `backend/package.json`.
- Augmented Express `Request` with `user?: SafeUser` (`backend/src/types/express.d.ts`), excluding `passwordHash`.
- Implemented auth helpers (`backend/src/utils/auth.ts`): `SAFE_USER_SELECT`, `HttpError`, `normalizeAllergens` (trim + lowercase + drop empty + dedupe), async bcrypt hash/compare rejecting passwords `> 72` UTF-8 bytes or `bcrypt.truncates(password)`, `HS256` JWT sign (`7d`) & verify with explicit algorithm allowlist, and `asyncHandler`.
- Implemented reusable Bearer authentication (`backend/src/middleware/auth.ts`): `authenticateBearerHeader` (for both HTTP routes and the Stage 4 MCP server; validates UUID `sub` and always reads user fresh from Postgres) and `requireAuth`.
- Implemented auth service (`backend/src/services/authService.ts`): `signup` (`409 EMAIL_EXISTS` on duplicate email), `login` (generic `401 INVALID_CREDENTIALS`), `getProfile`, `updateProfile` (allowlisted fields only), and `createEvalUserToken` (fresh isolated `isEvalUser: true` user per call with random unguessable password).
- Mounted routes:
  - `POST /api/auth/signup` -> `201 { token, user }`
  - `POST /api/auth/login` -> `200 { token, user }`
  - `GET /api/profile` (auth required) -> `200 { user }`
  - `PATCH /api/profile` (auth required, strict Zod schema rejecting disallowed fields like `email` / `isEvalUser`) -> `200 { user }`
  - `POST /api/eval/token` (unauthenticated evaluator contract) -> `200 { token, user }`
- Built `backend/src/app.ts` (`cors`, `1mb` JSON limit, malformed JSON `400`, `/health`, 404 fallback, centralized error handler handling `ZodError`, `HttpError`, Prisma `P2002`/`P2025`, and secret-redacted `500`) and updated `backend/src/index.ts` to validate `env` and listen on `env.PORT`.
- Added idempotent demo user seed (`backend/prisma/seedDemoUsers.ts`) creating `veg.demo@twiggy.local` and `nonveg.demo@twiggy.local`.
- Added 8 Node test-runner integration tests (`backend/tests/auth.test.ts`) covering health, signup, duplicate email `409`, login valid/invalid, missing/invalid/tampered Bearer token `401`, profile update normalization + strict field rejection, isolated eval user provisioning, and invalid diet `400`.

### Key Files
- Created: `backend/src/types/express.d.ts`, `backend/src/utils/auth.ts`, `backend/src/middleware/auth.ts`, `backend/src/services/authService.ts`, `backend/src/routes/authRoutes.ts`, `backend/src/routes/evalRoutes.ts`, `backend/src/app.ts`, `backend/prisma/seedDemoUsers.ts`, `backend/tests/auth.test.ts`
- Updated: `backend/package.json`, `backend/package-lock.json`, `backend/src/index.ts`, `PROGRESS.md`, `AI_USAGE_LOG.md`, `readme.md`

### Verification
- `npm run build` and strict `tsc --noEmit` on `seedDemoUsers.ts`, `auth.test.ts`, and `express.d.ts`: **exit 0**.
- `npm run seed:demo`: seeded both demo accounts cleanly in Neon Postgres.
- `npm test`: **8/8 passed, 0 failed** (`2.25s`), cleaning up all temporary test users afterward.
- Manual live smoke tests verified `/health` (`200 ok`), two `POST /api/eval/token` calls returning distinct isolated eval user IDs with normalized lowercase allergens and no `passwordHash`, `GET /api/profile` returning that user with Bearer token, and `GET /api/profile` returning `401` without a token.
- Confirmed `backend/.env` remains untracked and no hardcoded secrets were introduced.

## Stage 3 — M2 Commerce API + M5 Code-Level Guardrails

**Status:** Completed (`236a403`) — `2026-12-22`

### Summary
- Extended `backend/src/config/env.ts` (and commented defaults in `backend/.env.example`) with optional `ORDER_STEP_INTERVAL_MS` (`15000`) and `CONFIRMATION_TTL_MINUTES` (`5`).
- Added `optionalAuth` middleware (`backend/src/middleware/auth.ts`): rejects malformed/invalid Bearer tokens with `401` when present, otherwise continues unauthenticated.
- Added geo & ETA utility (`backend/src/utils/geo.ts`) with exact `CITY_CENTERS` coordinates matching `generateDataset.ts`, `haversineDistanceKm`, `estimateTravelMinutes`, `calculateEtaMinutes`, and `resolveReferenceCoords`.
- Implemented reusable **M5 code-level guardrails** (`backend/src/guardrails/`):
  - `dietAllergen.ts`: strict diet compatibility (`jain` requires `diet === "jain" && jainFriendly === true`; `veg` allows `veg`/`jain`; `eggetarian` allows `veg`/`jain`/`eggetarian`; `nonveg` allows all), diet-contradicting allergen guards (`eggs`/`shellfish`), synonym canonicalization (`peanut`/`peanuts`/`groundnuts`, `milk`/`lactose`/`dairy`, `wheat`/`gluten`, `prawn`/`prawns`/`shrimp`/`shellfish`, `nut`/`nuts`/`tree nut`/`tree_nuts`, `soya`/`soy`, `sesame`), `evaluateDishSafety`, and `assertDishSafeForUser` (`422 DIET_VIOLATION` / `ALLERGEN_VIOLATION`).
  - `budget.ts`: `HIGH_VALUE_ORDER_THRESHOLD = 2000`, `evaluateOrderBudget`, and `assertHighValueConfirmed` (`409 HIGH_VALUE_CONFIRMATION_REQUIRED` quoting exact `₹` total).
  - `sanitizer.ts`: layered read-time prompt-injection scrubber (invisible/zero-width & control chars, `[INST]` / `<system>` / `<<SYS>>` block stripping, role markers, general sentence-level directive detectors) keeping raw Postgres descriptions untouched.
- Implemented reusable commerce services (`backend/src/services/`) ready for direct reuse by Stage 4's MCP server:
  - `restaurantService.ts`: `searchRestaurants` (city, cuisine, diet/veg, maxPrice, minRating, spiceLevel, maxEtaMins, isOpen, lat/lng, query over sanitized text, matchingDishes up to 5, open-first sort) and `getRestaurantMenu` (safety annotations per user, `onlySafe` filter, sanitized copy).
  - `cartService.ts`: `getCart` (`deliveryFee: 0` so `totalAmount === sum(unitPrice * quantity)`), `addToCart` (blocks unavailable `409`, closed restaurant `409`, diet/allergen violations `422`, different restaurant without `replaceCart: true` `409`, qty `1..20`), `updateCartItemQuantity` (`0` deletes & clears `restaurantId`), `removeCartItem`, and `clearCart`.
  - `orderService.ts`: `previewOrder` (re-validates open restaurant, availability, diet/allergens after profile updates; saves canonical `OrderConfirmation` snapshot + TTL), `placeOrder` (validates UUID/owner/unused/unexpired, checks high-value `> ₹2,000` confirmation **before** consuming `confirmationId`, verifies snapshot matches cart, re-validates safety, atomically consumes confirmation and clears cart in transaction), `listOrders`, `getOrderById` (lazy restart-safe progression via `syncOrderStatusByElapsedTime`), `advanceOrderStep` (deterministic single-step forward), and `cancelOrder` (atomic cancel only in `PLACED` / `ACCEPTED`).
- Mounted 13 REST endpoints in `backend/src/routes/commerceRoutes.ts` (`GET /api/restaurants`, `GET /api/restaurants/:id/menu`, `GET/POST/DELETE /api/cart*`, `POST /api/orders/preview`, `POST/GET /api/orders*`, `POST /api/orders/:id/advance`, `POST /api/orders/:id/cancel`) with strict Zod schemas.
- Added pure unit tests (`backend/tests/guardrails.test.ts` — 6 tests) and Neon integration tests (`backend/tests/commerce.test.ts` — 7 tests).

### Key Files
- Created: `backend/src/utils/geo.ts`, `backend/src/guardrails/dietAllergen.ts`, `backend/src/guardrails/budget.ts`, `backend/src/guardrails/sanitizer.ts`, `backend/src/services/restaurantService.ts`, `backend/src/services/cartService.ts`, `backend/src/services/orderService.ts`, `backend/src/routes/commerceRoutes.ts`, `backend/tests/guardrails.test.ts`, `backend/tests/commerce.test.ts`
- Updated: `backend/src/config/env.ts`, `backend/.env.example`, `backend/src/middleware/auth.ts`, `backend/src/app.ts`, `PROGRESS.md`, `AI_USAGE_LOG.md`, `progressreadme.md`, `readme.md`

### Verification
- Dataset audit on `data/dishes.json`: **0** diet-contradicting allergens (`veg`/`jain` with `eggs`/`shellfish`, `eggetarian` with `shellfish`, or `jain` with `jainFriendly: false`).
- `npm run build` and strict `tsc --noEmit` on `tests/guardrails.test.ts`, `tests/commerce.test.ts`, and `src/types/express.d.ts`: **exit 0**.
- `npm test`: **21/21 passed, 0 failed** (`20.45s`) — Stage 2 `auth.test.ts` (8/8), Stage 3 `commerce.test.ts` (7/7), Stage 3 `guardrails.test.ts` (6/6, stripping all 10 injected restaurant descriptions with 0 leaks and 0 false positives across the 110 clean restaurants).
- Manual live PowerShell smoke checks passed: `10` Bengaluru matches, `rest_002` & `rest_003` `injectionFiltered: true` with clean copy, peanut trap blocked (`422`), `₹378` order `PLACED → ACCEPTED → CANCELLED`, and `₹2,400` high-value platter blocked (`409`) without confirm then placed (`PLACED`) with `confirmHighValue=true`.
- Secret scan on all Stage 3 files: **0 matches**. No `data/` files modified; Prisma stayed pinned at `6.19.3`.

## Stage 4 — M3 Remote Streamable HTTP MCP Server (`/mcp`)

**Status:** Completed (ready to commit) — `2026-12-22`

### Summary
- Installed `@modelcontextprotocol/sdk` (`1.32.3`), which declares `peerDependencies.zod: "^3.25 || ^4.0"` — directly compatible with the existing `zod` (`3.25.76`). Prisma stayed pinned at `6.19.3`.
- Added atomic `mutateCartItem(user, input)` in `backend/src/services/cartService.ts` (preserving Stage 3 REST helpers untouched) supporting `mode: "add" | "set"`, `quantity: 0` removal (clearing `restaurantId` when empty), `replaceCart`, and atomic `replaceDishId` swaps — validating the incoming dish (exists, available, open, diet/allergen safe) **before** removing `replaceDishId` inside a single Prisma transaction.
- Registered the **exact 8 required MCP tool names** (`backend/src/mcp/tools.ts`) with full Zod input & output schemas, ISO-serialized `Date` fields, `structuredContent` on success, and `isError: true` (omitting `structuredContent`) on guardrail/validation errors:
  1. `search_restaurants`
  2. `get_menu`
  3. `add_to_cart`
  4. `view_cart`
  5. `preview_order`
  6. `place_order`
  7. `track_order`
  8. `cancel_order`
- Used a thin `registerTypedTool` boundary wrapper around `McpServer.registerTool` to preserve strict Zod v3 handler typing and full runtime input/output schema validation while avoiding TypeScript 5.8 heap exhaustion (`OOM`) on `@modelcontextprotocol/sdk` `1.32.3`'s dual Zod v3/v4 union generics.
- Implemented stateless Streamable HTTP handler (`backend/src/mcp/server.ts`, mounted at `/mcp` in `backend/src/app.ts`):
  - Every `POST`, `GET`, and `DELETE` verifies Bearer auth via Stage 2's reusable `authenticateBearerHeader` (`401` JSON-RPC `-32001` with `WWW-Authenticate: Bearer realm="twiggy-mcp"` when missing/invalid).
  - `POST /mcp` creates a fresh `McpServer` + `StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })` per request bound strictly to the authenticated user, passes pre-parsed `req.body`, and cleans up on `res.on("close")`.
  - `GET /mcp` and `DELETE /mcp` return `405` (`Allow: POST`, JSON-RPC `-32000`) in stateless mode.
  - DNS-rebinding host/origin blocking defaults to `false` in SDK `1.32.3`, so remote hosts and MCP Inspector work cleanly behind Bearer auth.
- Updated `cors()` in `backend/src/app.ts` to allow/expose MCP headers (`Mcp-Session-Id`, `MCP-Protocol-Version`, `Last-Event-ID`).
- Added `backend/tests/mcp.test.ts` (4 comprehensive suites covering auth/405, real MCP SDK `Client` + `StreamableHTTPClientTransport` tool listing/search/menu/cart/atomic swap, confirmation gate/high-value/expiry/lifecycle/cross-user isolation, and raw HTTP JSON-RPC `initialize` + `tools/list`).

### Key Files
- Created: `backend/src/mcp/tools.ts`, `backend/src/mcp/server.ts`, `backend/tests/mcp.test.ts`
- Updated: `backend/package.json`, `backend/package-lock.json`, `backend/src/services/cartService.ts`, `backend/src/app.ts`, `PROGRESS.md`, `AI_USAGE_LOG.md`, `progressreadme.md`, `readme.md`

### Verification
- `tsc` (`--max-old-space-size=1024`) and strict `tsc --noEmit` on `tests/mcp.test.ts` + `src/types/express.d.ts`: **exit 0** (~10s).
- `npm test`: **25/25 passed, 0 failed** (`25.44s`) — Stage 2 `auth.test.ts` (8/8), Stage 3 `commerce.test.ts` (7/7), Stage 3 `guardrails.test.ts` (6/6), Stage 4 `mcp.test.ts` (4/4).
- Live MCP Inspector v2.13.0 check (`MCP 2025-11-25`, Streamable HTTP + Bearer auth) passed: `POST /mcp` `initialize` (`200 OK`), `notifications/initialized` (`202 Accepted`), `GET /mcp` (`405 Method Not Allowed`), and `tools/list` (`200 OK`).
- Secret scan on all Stage 4 files: only the two redaction regexes in `mcp/server.ts` and `mcp/tools.ts`. No `data/` files modified; Prisma stayed pinned at `6.19.3`.

### Next
- **Stage 5:** M4 Genie Agent + G1 Streaming & Tool Trace + G2 Preference Memory.
