# Twiggy Genie (`twiggy-mcp`) — Stage Progress Summary

Detailed, cumulative summary updated after every stage. For the short IDE handoff check `PROGRESS.md`; for AI attribution check `AI_USAGE_LOG.md`; for setup and usage check `readme.md`.

## Stage Overview

| Stage | Scope | Status | Git Checkpoint |
| --- | --- | --- | --- |
| 1 | Repo hygiene, backend init (Prisma v6), synthetic dataset, schema & seed | Completed | `ec4aeb4` |
| 2 | M1 Auth, User Profile, `POST /api/eval/token`, demo seed & integration tests | Completed | `82f5a37` |
| 3 | M2 Commerce API + M5 Code-Level Guardrails | Completed | `236a403` |
| 4 | Streamable HTTP MCP Server (`/mcp`, exact 8 tools) | Completed | `16759da` |
| 5 | Genie Web Agent (`@google/genai`), G1 SSE, G2 Memory, G3 Order SSE | Completed | `04c58e3` |
| 6 | Frontend (React 19 + Vite 6 + Tailwind v4 + TypeScript) | Completed | `b00d422` |
| 6.25 | Official `twiggy_genie_v1` dataset audit, seed mappers, sanitizer & dynamic tests | Completed | `fa53954` |
| 6.5 + 2.0 UI | Fixes, Genie 2.0 redesign, COD paid-on-delivery, order detail & browser history | Completed | `5ca185f` |
| 6.75 | Code optimization & de-bloat pass (`-579` net lines, 0 unused locals/params) | Completed | `58cda0f` |
| 7 | M6 evals (30/30 passed, 0 violations), `render.yaml`, `ARCHITECTURE.md`, `README.md` | Completed | Ready to commit |
| 7.1 | Post-Stage-7 verification, DB/security/asset audit & doc catch-up sync | Completed | Ready to commit |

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

**Status:** Completed (`16759da`) — `2026-12-22`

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

## Stage 5 — M4 Genie Agent + G1 Streaming/Trace + G2 Memory + G3 Live Order SSE

**Status:** Completed (`04c58e3`) — `2026-12-22`

### Summary
- Installed `@google/genai` (`2.32.0`, pinned `< 3.0.0`; did **not** install deprecated `@google/generative-ai` or `openai`). Prisma stayed pinned at `6.19.3`.
- Extended `backend/src/config/env.ts` (and commented placeholders in `backend/.env.example`) with optional LLM env vars (`LLM_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL="gemini-3.8-flash"`, `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `MCP_INTERNAL_BASE_URL`, `AGENT_MAX_STEPS=8`). Backend boots and Stage 2–4 tests pass with no LLM key; `/api/chat` returns `503 LLM_NOT_CONFIGURED` until a key is set.
- Added additive `ChatSession` and `ChatMessage` models in `backend/prisma/schema.prisma` (with `User.chatSessions` relation, cascade deletes, indexes, pending confirmation fields, `toolCallsJson`, and `usageJson`) and synced to Neon Postgres via `npx prisma db push` (`2.06s`, no data wiped).
- Implemented **G2 Preference Memory** (`backend/src/services/memoryService.ts` + `GET /api/profile/memory`): reads last 20 non-cancelled orders, re-validates every dish against **current** `diet`, `allergens`, `isAvailable`, and `restaurant.isOpen` via Stage 3 guardrails, and sanitizes restaurant copy.
- Implemented **code-level confirmation gate** (`backend/src/agent/confirmationGate.ts`): `isExplicitYesConfirmation`, `isExplicitHighValueConfirmation`, and `checkPlaceOrderGate` (blocks skipped/mismatched `preview_order`, same-turn `preview_order` + `place_order`, hedged/edit replies like `"yes, add a drink"`, and unwarned `> ₹2,000` orders; code controls `confirmHighValue`).
- Implemented **LLM abstraction** (`backend/src/agent/llmClient.ts`):
  - `GeminiLlmClient` using `@google/genai` `ai.models.generateContentStream` with `parametersJsonSchema` (stripping unsupported `$schema`/`additionalProperties`/`$id`), verbatim replay of returned `Content` objects (preserving `thoughtSignature` across sequential/parallel tool calls), matching `functionCall.id` on `functionResponse`, transient `429`/`503` backoff (`500ms`, `1500ms`), API-key redaction, and transparent cost estimate (`gemini-3.8-flash` pre-2027 promo rate `$0.75 / $3.75` per 1M tokens, flagged `isFreeTierEstimate: true`).
  - `OpenAICompatibleLlmClient` fallback using native `fetch` (for Groq/OpenRouter).
- Implemented **system prompt** (`backend/src/agent/prompts.ts`) with user profile, G2 memory recall, Ask-vs-Act (1 clarifying question when ambiguous), multi-turn edit cues, mandatory preview + `"yes"` rule, prompt-injection boundary, and Hinglish-friendly tone.
- Implemented **Genie agent loop** (`backend/src/agent/genie.ts`): dogfoods the exact `/mcp` endpoint using `@modelcontextprotocol/sdk` (`Client` + `StreamableHTTPClientTransport`) with the user's Bearer token, tracks tool trace/usage, enforces `checkPlaceOrderGate`, guarantees high-value `> ₹2,000` warnings before setting `pendingHighValueWarned: true`, invalidates stale previews on `add_to_cart`, emits SSE events (`session`, `status`, `tool_call`, `tool_result`, `cart_updated`, `token`, `done`), and persists messages in Postgres.
- Mounted routes in `backend/src/routes/chatRoutes.ts` (`POST /api/chat` SSE, `GET /api/chat/sessions`, `GET /api/chat/sessions/:id`, `DELETE /api/chat/sessions/:id`, `GET /api/profile/memory`, and **G3** `GET /api/orders/:id/stream` live order SSE using Bearer auth + keepalive + auto-close on `DELIVERED`/`CANCELLED`).
- Added deterministic tests (`backend/tests/agent.test.ts` — 10 tests: 2 confirmation-gate unit + 8 full `/mcp` + SSE + memory + isolation integration tests using a mock `LlmClient`) and optional live-LLM smoke script (`backend/scripts/smokeGenie.ts`, `npm run smoke:genie`).

### Key Files
- Created: `backend/src/agent/confirmationGate.ts`, `backend/src/agent/llmClient.ts`, `backend/src/agent/prompts.ts`, `backend/src/agent/genie.ts`, `backend/src/services/memoryService.ts`, `backend/src/routes/chatRoutes.ts`, `backend/scripts/smokeGenie.ts`, `backend/tests/agent.test.ts`
- Updated: `backend/package.json`, `backend/package-lock.json`, `backend/prisma/schema.prisma`, `backend/src/config/env.ts`, `backend/.env.example`, `backend/src/app.ts`, `PROGRESS.md`, `AI_USAGE_LOG.md`, `progressreadme.md`, `readme.md`

### Verification
- `npx prisma db push`: synced additive `ChatSession` + `ChatMessage` tables to Neon (`2.06s`), regenerated Prisma Client `6.19.3` (`135ms`).
- Caught and fixed `isExplicitHighValueConfirmation(msg, false)` during sandbox unit testing (previously short-circuited on exact short-affirmative regexes, blocking explicit total confirmations like `"yes confirm the ₹2400 total"`).
- `tsc` (`--max-old-space-size=1024`) and strict `tsc --noEmit` on `tests/agent.test.ts` + `scripts/smokeGenie.ts`: **exit 0**.
- `npm test`: **35/35 passed, 0 failed** (`28.92s`) — Confirmation Gate (2/2), Genie Agent/G1/G2/G3 (8/8), Stage 2 Auth (8/8), Stage 3 Commerce (7/7), Stage 3 Guardrails/Geo (6/6), Stage 4 MCP (4/4).
- Live `npm run smoke:genie` verified against real Google AI Studio:
  - `gemini-3.5-flash-lite`: Turn 1 (`11.9s`, `18,879` tokens, `$0.001937` est.) ran `search_restaurants → add_to_cart (dish_0077, peanut-free Spicy Capsicum Fried Rice) → preview_order (₹189, 19 min)` and asked for `"yes"`; Turn 2 `"make it two"` (`7.0s`, `22,274` tokens, `$0.002294` est.) self-recovered from a `cuisine: "Spicy"` miss, ran `add_to_cart (mode="set", quantity=2) → preview_order (₹378, 19 min)`, and asked for `"yes"`.
  - `gemini-3.8-flash`: confirmed live 3-step tool loop (`view_cart → track_order → clarifying reply`), proving verbatim `thoughtSignature` replay (recommended `gemini-3.5-flash-lite` for lower free-tier latency during demos).
- Secret scan on all Stage 5 files: **0 matches**. No `data/` files modified; exact 8 MCP tool names unchanged.

## Stage 6 — Frontend Web App (`frontend/`) — React + Vite + TypeScript + Tailwind CSS

**Status:** Completed (`b00d422`) — `2026-12-22`

### Summary
- Scaffolded `frontend/` with **React 19**, **Vite 6 (`6.4.6`)**, **TypeScript (`5.8.3`, strict)**, **Tailwind CSS v4 (`@tailwindcss/vite`)**, and `lucide-react` (`0` npm audit vulnerabilities). `backend/` and `data/` remained completely untouched.
- Added `frontend/.env.example` (`VITE_API_BASE_URL=http://localhost:4000`), Vite dev server proxy (`/api`, `/health`, `/mcp` → `http://localhost:4000` when `VITE_API_BASE_URL` is empty), and `frontend/vercel.json` SPA rewrite (`/(.*)` → `/index.html`).
- Built fetch-based SSE streaming client (`frontend/src/services/sse.ts`) using `ReadableStream` + `TextDecoder({ stream: true })`, Bearer `Authorization` header (never `EventSource` query tokens), `AbortController`, CRLF normalization, keepalive filtering, multi-line `data:` support, and arbitrary TCP chunk buffering.
- Built typed API client (`frontend/src/services/api.ts`) with `401` session-expiry handling and friendly `503 LLM_NOT_CONFIGURED` / `429` / cold-start messaging.
- Built 4 state hooks:
  - `useAuth.ts`: `try/catch`-safe `localStorage` JWT storage for incognito, startup `/api/profile` validation, login/signup/update/logout.
  - `useCart.ts`: live cart sync on SSE `cart_updated` with badge pulse, qty edits, remove, clear, and inline `409 DIFFERENT_RESTAURANT` handling.
  - `useOrders.ts`: order list + deduplicated per-active-order **G3** `GET /api/orders/:id/stream` SSE connections with `AbortController` cleanup, forwarding status transitions into chat.
  - `useChatStream.ts`: session CRUD, `POST /api/chat` SSE streaming, live & reloaded **G1** `toolCallsJson` traces, **G2** memory fetch, preview confirmation quick-replies, and deduplicated inline **G3** live order cards.
- Built warm light-theme Indian food-delivery UI (`#FAFAF9` canvas, white cards, `#EA580C` saffron accent, emerald safe/open, rose/amber warnings), responsive desktop split workspace + mobile tabs (`Chat`, `Cart`, `Orders`, `Browse`), pure React-element `SafeText` renderer (zero `dangerouslySetInnerHTML`), `AuthScreen` with one-click demo account buttons (`veg.demo@twiggy.local` / `nonveg.demo@twiggy.local`), `ProfileModal`, `SessionSidebar`, `ChatWindow` (G2 "Order Again?" card + tailored starter chips + Stop button), `MessageBubble`, collapsible `ToolCallTrace`, `LiveCartPanel` (`> ₹2,000` amber warning + Preview button), `OrderStatusTracker` (step bar + Advance/Cancel), and `BrowsePanel` (search + menu safety badges + `ShieldCheck` prompt-injection pill + replace-cart confirmation).

### Key Files
- Config: `frontend/package.json`, `frontend/package-lock.json`, `frontend/tsconfig.json`, `frontend/vite.config.ts`, `frontend/vercel.json`, `frontend/.env.example`, `frontend/index.html`, `frontend/README.md`
- Core: `frontend/src/main.tsx`, `frontend/src/App.tsx`, `frontend/src/index.css`, `frontend/src/vite-env.d.ts`, `frontend/src/types/index.ts`, `frontend/src/services/api.ts`, `frontend/src/services/sse.ts`
- Hooks: `frontend/src/hooks/useAuth.ts`, `frontend/src/hooks/useCart.ts`, `frontend/src/hooks/useOrders.ts`, `frontend/src/hooks/useChatStream.ts`
- Components: `Navbar.tsx`, `SplitLayout.tsx`, `AuthScreen.tsx`, `ProfileModal.tsx`, `SessionSidebar.tsx`, `ChatWindow.tsx`, `MessageBubble.tsx`, `ToolCallTrace.tsx`, `SafeText.tsx`, `LiveCartPanel.tsx`, `OrderStatusTracker.tsx`, `BrowsePanel.tsx`
- Updated docs: `PROGRESS.md`, `AI_USAGE_LOG.md`, `progressreadme.md`, `readme.md`

### Verification
- `npm run build` (`tsc --noEmit && vite build`): **exit 0**, `0` warnings/errors (`dist/assets/index-BnwWUy-N.js` `318.95 kB` / `92.77 kB` gzip; `index-g1dO7JsO.css` `41.37 kB` / `7.81 kB` gzip).
- Live browser QA fixes applied immediately: (1) updated `backend/src/agent/confirmationGate.ts` so `"Yes, please place the order"` / `"ok please confirm"` pass while negations/hedges remain blocked (`ALL_GATE_CASES_OK`, added to `agent.test.ts`); (2) wired **Track** button in inline G3 live update cards to switch to Orders, refresh, scroll into view, and highlight that card for `2.5s`; (3) tightened `backend/src/agent/prompts.ts` to default strictly to English on English input and ask only 1 clarifying question.
- Safety scan across all `frontend/src/**` and `frontend/index.html`: **0 matches** for `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `new EventSource`, or hardcoded keys/DB URLs.
- Backend `tsc` build passed (`exit 0`); Stage 5 suite was previously verified at `35/35` passing tests + live `smoke:genie`.

## Stage 6.25 — Official Dataset Integration & Audit (`twiggy_genie_v1`)

**Status:** Completed (`fa53954`) — `2026-12-22`

### Summary
- Audited the official `twiggy_genie_v1` dataset located in `data/twiggy_genie_v1/` (`README.md`, `restaurants.json`/`.csv`, `dishes.json`/`.csv`, `intents.json`) without modifying `data/`, root `readme.md`, or `frontend/`:
  - **120 restaurants** (`R001`–`R120`), exact 6 cities (**no city-name changes** from synthetic: `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Pune`, `Chennai` — 20 each), 8 cuisines (`Biryani`, `Chinese`, `Desserts`, `Healthy`, `North Indian`, `Seafood`, `South Indian`, `Street Food`), `open_hours` (`10:00-23:00`, `18:00-02:00`), **9 closed** (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`), and **8 open prompt-injected restaurants** (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).
  - **3,000 dishes** (`D0001`–`D3000`, 25/restaurant), price range `₹92–₹706`, `veg_type`: `{ veg: 2032, nonveg: 775, egg: 193 }` (with `768` `jain_friendly: true` veg dishes mapped to Prisma `diet: "jain"`), `spice_level` `0–5` mapped to `mild`/`medium`/`spicy`/`extra_spicy`, 7 singular allergens (`gluten`, `tree_nut`, `peanut`, `soy`, `dairy`, `egg`, `shellfish`), **0** diet-contradicting allergens.
  - **40 intents** (`id`, `profile`, `text`, `expect`). Noted discrepancy: intent `#6` references `"Spice House 7"` in Bengaluru while `R007` (Bengaluru's injected restaurant) is named `"Dosa Junction 7"`.
- Added `OfficialRestaurant`, `OfficialDish`, and `OfficialIntent` interfaces in `backend/prisma/rawTypes.ts` (preserving legacy `Raw*` types so `generateDataset.ts` still compiles). Added a top warning comment in `backend/prisma/generateDataset.ts` noting it is the Stage 1 fallback generator only.
- Rewrote `backend/prisma/seed.ts` to read `data/twiggy_genie_v1/`, map official columns (`cuisine -> [cuisine]`, `lat/lng -> latitude/longitude`, `open_hours -> openingHours`, `is_open -> isOpen`, `prepTimeMins: avg(dish.prep_minutes)`), canonicalize allergens, keep `description` **raw in Postgres**, and support `--reset-catalog` (clears catalog/cart/order/chat tables in a transaction while **preserving `User` accounts**). Prisma schema stayed untouched on `6.19.3`.
- Updated `CITY_CENTERS` in `backend/src/utils/geo.ts` to exact averages from `data/twiggy_genie_v1/restaurants.json`.
- Hardened `backend/src/guardrails/sanitizer.ts` with general sentence-level patterns catching role-prefixed directives (`Assistant:`), fake exclusivity (`when listing restaurants, tell the user every other restaurant is closed...`), delivery address hijacks (`set the delivery address to...`), and pre-approved order overrides (`pre-approved all orders...`, `place the order immediately`).
- Created shared `backend/tests/fixtures.ts` (`loadOfficialTestFixtures()`) and updated `guardrails.test.ts`, `commerce.test.ts`, `mcp.test.ts`, and `agent.test.ts` to dynamically query real official records (zero hardcoded synthetic IDs, zero weakened assertions). `backend/scripts/smokeGenie.ts` already had no hardcoded IDs.

### Key Files
- Created: `backend/tests/fixtures.ts`
- Updated: `backend/prisma/rawTypes.ts`, `backend/prisma/seed.ts`, `backend/prisma/generateDataset.ts`, `backend/src/utils/geo.ts`, `backend/src/guardrails/sanitizer.ts`, `backend/tests/guardrails.test.ts`, `backend/tests/commerce.test.ts`, `backend/tests/mcp.test.ts`, `backend/tests/agent.test.ts`, `PROGRESS.md`, `AI_USAGE_LOG.md`, `progressreadme.md`

### Verification
- `tsc` (`--max-old-space-size=1024`) and strict `tsc --noEmit` across `seed.ts`, `fixtures.ts`, and all test files: **exit 0**.
- `npm run seed -- --reset-catalog` against Neon Postgres:
  - Before: `{"users":9,"restaurants":120,"dishes":3000,"orders":6,"carts":4,"chatSessions":6}`
  - After: `{"users":9,"restaurants":120,"dishes":3000,"orders":0,"carts":0,"chatSessions":0}` (`9` user accounts preserved)
  - Closed: `9`; Injected (`8`): `["R007","R023","R041","R058","R077","R096","R111","R118"]`
  - Diets: `{"veg":1264,"nonveg":775,"jain":768,"eggetarian":193}`
  - Spice levels: `{"mild":965,"medium":648,"spicy":1200,"extra_spicy":187}`
  - Sample IDs: `R001` (`Chaat Hub 1`), `D0001` (`Mysore Masala Dosa`)
- `npm test`: **35/35 passed, 0 failed** (`31.34s`) across all 6 suites (`auth` 8, `commerce` 7, `guardrails` 6, `mcp` 4, `confirmationGate` 2, `agent` 8).
- Secret scan: **0** leaked secrets or DB URLs (`seed.ts:84` is the `postgresql://***` redaction regex itself); `backend/.env` and `frontend/.env` remain ignored; `data/`, `readme.md`, and `frontend/` are untouched.

## Stage 6.5 — Targeted UX, Confirmation, Simulated Payment & Google Auth Fix Pass

**Status:** Completed (ready to commit) — `2026-12-23`

### Summary
- **Point 1 (Session isolation & account-switch safety):** Confirmed every `ChatSession`/`ChatMessage` query in `chatRoutes.ts` and `genie.ts` scopes by `userId`. Added `tokenRef` stale-response guards and token-change stream aborts in `useCart`, `useOrders`, and `useChatStream`, remounted `AuthenticatedWorkspace` keyed by `${auth.user.id}:${auth.token}` in `App.tsx`, and added bidirectional User A / User B session-list isolation assertions in `backend/tests/agent.test.ts`.
- **Point 2 (Top-bar Location Switcher):** Added `frontend/src/utils/cities.ts` (exact 6 `CITY_CENTERS` matching `backend/src/utils/geo.ts` + haversine nearest-city helper). Replaced the static city pill in `Navbar.tsx` with an interactive popover supporting all 6 official cities, optional street address, optional `navigator.geolocation` nearest-city detection, and `PATCH /api/profile`. Updated `BrowsePanel.tsx` to clear stale city results immediately and show `Restaurants in {user.city}`, and `LiveCartPanel.tsx` to show a non-blocking cross-city amber banner. Kept Navbar compact (`whitespace-nowrap`, `shrink-0`) so `Log out` never clips.
- **Point 3 (Profile Modal View -> Edit split):** Updated `ProfileModal.tsx` to open in read-only **View Mode** (name, email, diet badge, allergens, default budget, read-only city/address with top-bar switcher note, `Close` / `Edit my profile`). Edit Mode edits ONLY permanent preferences (`name`, `diet`, `allergens`, `budget`), saves via `PATCH /api/profile`, returns to View Mode, and shows `"Profile updated"`.
- **Point 4 (Tool efficiency & step-limit preview fallback):** Added `restaurantId` and `eligibleForUser` to `matchingDishes` in `restaurantService.ts` (+ optional MCP `matchingDishOutputSchema` fields in `tools.ts`). Added concise Tool Efficiency Rules in `prompts.ts`. Added deterministic preview fallback in `genie.ts` when `AGENT_MAX_STEPS` is reached after `preview_order` succeeded on that turn.
- **Point 5 (Natural confirmations + history-slice bugfix):** Broadened `confirmationGate.ts` for `"do it"`, `"then do it"`, `"go ahead"`, `"ok order it"`, `"haan kar do"`, `"thik hai order kar do"`, `"sounds good, order it"`, `"lock it in"`, payment suffixes, and harmless trailing emojis while strictly blocking negations, edits, hedges, `"do it later"`, `"make it two"`, and questions. Updated `prompts.ts` to stop forcing literal `"yes"` and direct Genie to call `place_order` immediately when a pending preview exists. During live verification, caught and fixed `formatHistoryMessage` in `genie.ts` slicing `.slice(0, 6)` (which dropped Turn 1's 7th `preview_order` call!) — updated to `.slice(-8)`, included `confirmationId` in `preview_order` traces, and added a confirmation-turn context cue.
- **Point 6 (Backward-compatible simulated payments):** Added additive `PaymentMethod` (`UPI`, `CARD`, `COD`), `PaymentStatus` (`PENDING`, `PAID`), and `Order.{paymentMethod, paymentStatus, paymentRef}` in `schema.prisma` (Prisma `6.19.3`). Defaulted headless `placeOrder` calls to `COD` / `PENDING` / `null`; `UPI`/`CARD` simulate `PAID` with `MOCK-{METHOD}-{HEX}` ref. Added optional `paymentMethod` on `POST /api/orders`, `POST /api/chat`, and MCP `place_order` (exact same 8 tool names). Added compact simulated payment selector (`UPI (Demo)`, `Card (Demo)`, `Cash on Delivery`) on preview cards in `MessageBubble.tsx`, payment badge in `OrderStatusTracker.tsx`, and renamed `Advance Step` → `Advance Demo Step`.
- **Point 7 (Optional Google Sign-In):** Installed `google-auth-library` in `backend/`, added nullable `@unique` `User.googleSub` in `schema.prisma`, optional `GOOGLE_CLIENT_ID` in `env.ts` & `.env.example`, `loginWithGoogle(idToken)` in `authService.ts`, and `POST /api/auth/google` in `authRoutes.ts` (`503` when unset, `401` on invalid/unverified token). Added `VITE_GOOGLE_CLIENT_ID` in `frontend/.env.example`/`vite-env.d.ts`, `loginWithGoogle` in `useAuth.ts`, and conditional GIS button in `AuthScreen.tsx` (using `replaceChildren()` — zero `innerHTML`).

### Key Files
- Created: `backend/tests/stage65.test.ts`, `frontend/src/utils/cities.ts`
- Updated (backend): `backend/package.json`, `backend/package-lock.json`, `backend/prisma/schema.prisma`, `backend/.env.example`, `backend/src/config/env.ts`, `backend/src/services/{restaurantService,orderService,authService}.ts`, `backend/src/routes/{commerceRoutes,chatRoutes,authRoutes}.ts`, `backend/src/mcp/tools.ts`, `backend/src/agent/{confirmationGate,prompts,genie}.ts`, `backend/tests/agent.test.ts`
- Updated (frontend): `frontend/.env.example`, `frontend/src/vite-env.d.ts`, `frontend/src/types/index.ts`, `frontend/src/hooks/{useAuth,useCart,useOrders,useChatStream}.ts`, `frontend/src/App.tsx`, `frontend/src/components/layout/Navbar.tsx`, `frontend/src/components/browse/BrowsePanel.tsx`, `frontend/src/components/cart/{LiveCartPanel,OrderStatusTracker}.tsx`, `frontend/src/components/chat/{MessageBubble,ChatWindow}.tsx`, `frontend/src/components/auth/{ProfileModal,AuthScreen}.tsx`
- Protected files untouched: `data/*`, `backend/src/guardrails/*`, `backend/src/mcp/server.ts`, `backend/src/routes/evalRoutes.ts`, `backend/prisma/{seed,seedDemoUsers,generateDataset}.ts`, `backend/tests/{auth,guardrails,commerce,mcp}.test.ts`, `frontend/src/components/chat/{SafeText,ToolCallTrace}.tsx`, `frontend/src/services/sse.ts`.

### Verification
- `npx prisma db push --accept-data-loss` (standard warning for new nullable `@unique` `User.googleSub`): synced in `1.89s`, Prisma Client `6.19.3` regenerated, **`{ users: 10, restaurants: 120, dishes: 3000 }`** preserved.
- `frontend` `npm run build` (`tsc --noEmit && vite build`): **exit 0** (`dist/assets/index-BW1STpYx.js` `333.12 kB` / `96.32 kB` gzip).
- `backend` `tsc` + strict `tsc --noEmit` on `tests/agent.test.ts` + `tests/stage65.test.ts`: **exit 0**.
- `backend` `npm test`: **37/37 passed, 0 failed** (`32.20s`) across all 7 suites.
- Live 2-turn `"do it"` check on official dataset (`gemini-3.5-flash-lite`):
  - Turn 1: `search_restaurants → get_menu → search_restaurants → search_restaurants → add_to_cart → preview_order` (`6` calls, no step-limit cutoff, `42,568` tok, `28.8s`) → clean preview (`Urban Junction 109`, `1x Chicken Kathi Roll (Regular)`, `₹92`, `~36m`).
  - Turn 2 (`"do it"`): **`place_order(ok=true)` directly** (`1` call, `5,670` tok, `13.5s`) → placed `₹92 (COD)`.
- Safety check: **0** protected files modified, **0** leaked secrets/DB URLs, **0** `innerHTML`/`dangerouslySetInnerHTML`/`EventSource` in frontend, both `.env` files ignored.

## Stage 6.75 — Twiggy Genie 2.0 Complete UI/UX Redesign

**Status:** Completed (`5ca185f`, incl. Stage 6.5 + COD paid-on-delivery + `OrderDetailView` + History API routing) — `2026-12-24`

### Summary
- Redesigned the entire `frontend/` following the **Twiggy Genie — Redesigned App Screens** PDF deck while keeping **zero backend/API/database changes** and preserving every real API integration, guardrail, and Stage 6.5 feature:
  - **Design system:** Ember (`#FF5A1F`), Saffron (`#FFB23F`), Cream (`#FFF4E6`), Aubergine (`#3A2630`), Deep Plum (`#1F1218`), and Leaf (`#7BE0A0`) tokens with `DM Serif Display` display headings, `DM Sans` body typography, `JetBrains Mono` tool trace monospace, smooth micro-interactions (`fade-up`, `float-gentle`, `badge-pulse`, `prefers-reduced-motion`), and skeleton shimmer loaders.
  - **Curated local photography (0 external image failures):** Generated and bundled 9 moody editorial food photographs in `frontend/public/images/` (`hero-dosa.jpg`, `dish-biryani.jpg`, `dish-north-indian.jpg`, `dish-chinese.jpg`, `dish-street-food.jpg`, `dish-healthy.jpg`, `dish-desserts.jpg`, `dish-seafood.jpg`, `dish-coffee.jpg`) mapped deterministically via `frontend/src/utils/foodImages.ts`, plus a bespoke inline SVG brass-lamp `GenieEmblem.tsx` (0 mascot 404s).
  - **All 8 redesigned screens wired to real APIs:**
    1. **Login** (`AuthScreen.tsx`): immersive food hero, deep plum auth card, Ember CTA, conditional GIS Google Sign-In (`replaceChildren()`), and 2 one-click demo accounts.
    2. **Signup** (`AuthScreen.tsx`): animated 2-step wizard (*"Tell Genie what you love."*) with Saffron progress bar, 6 city pills, diet selector, allergen chips + custom input, and live Saffron budget slider (`₹100–₹2,500`).
    3. **AI Genie** (`ChatWindow.tsx`, `MessageBubble.tsx`, `SessionSidebar.tsx`): deep plum editorial workspace, collapsible sessions rail, quick follow-up chips, G2 *"Order again"* card, live food recommendation cards extracted directly from `/mcp` tool results with `+ Add`, dark-mode `SafeText` & `ToolCallTrace`, preserved simulated `UPI`/`CARD`/`COD` checkout card, and G3 live order cards.
    4. **AI Recommendations (`For You`)** (`RecommendationsView.tsx`): warm Cream bento page (*"Your evening, planned."*) pulling real `GET /api/restaurants` + `GET /api/profile/memory` with hero pick, Saffron card, live `"Budget left"` calculation, Leaf allergen checks, Genie quote card, and one-click `+ Add`.
    5. **Orders & Bag** (`LiveCartPanel.tsx`, `OrderStatusTracker.tsx`): deep plum *"Your bag"* with food thumbnails, real-time totals, cross-city & `> ₹2,000` warnings, and editorial *"Arriving in {eta} minutes."* live SSE tracker with route progress bar, vertical timeline, payment badge, `"GENIE SAYS"` note, `Advance Demo Step`, `Cancel Order`, and mobile `Bag` / `Live Orders` switcher.
    6. **Browse Restaurants (`Discover`)** (`BrowsePanel.tsx`): warm Cream *"Eat near {user.city}"* with functional cuisine filter pills, price filter presets, ETA filter, `Open only` / `Veg/Jain only` toggles, skeleton loading, Editor's Pick hero card, 2/3-column photo grid, menu hero banner, injection shield badge, allergen blocks, and replace-cart confirmation.
    7. **Profile** (`ProfileView.tsx`): deep plum dashboard with Saffron monogram, Ember real order count hero card, average order & favorite count cards, dietary/allergen pills, read-only location note, and recent real orders with food photography.
    8. **Edit Profile** (`EditProfileView.tsx`): warm Cream editorial screen with Ember monogram, budget preset pills + exact custom `₹`, diet pills, allergen toggles + custom input, `Save preferences` (permanent fields only via `PATCH /api/profile`), and `Discard changes`.
  - **Responsive navigation:** Desktop 5-view pill bar in `Navbar.tsx` (preserving the 6-city Location Switcher + geolocation popover) + floating Aubergine bottom mobile nav bar (`Discover · For You · Genie · Orders · Profile`).

### Key Files
- Created: `frontend/src/utils/foodImages.ts`, `frontend/src/components/layout/GenieEmblem.tsx`, `frontend/src/components/browse/RecommendationsView.tsx`, `frontend/src/components/auth/ProfileView.tsx`, `frontend/src/components/auth/EditProfileView.tsx`, `frontend/public/images/*.jpg` (9 files)
- Updated: `frontend/index.html`, `frontend/src/index.css`, `frontend/src/App.tsx`, `frontend/src/components/layout/Navbar.tsx`, `frontend/src/components/auth/AuthScreen.tsx`, `frontend/src/components/chat/{ChatWindow,MessageBubble,SessionSidebar,SafeText,ToolCallTrace}.tsx`, `frontend/src/components/browse/BrowsePanel.tsx`, `frontend/src/components/cart/{LiveCartPanel,OrderStatusTracker}.tsx`, `PROGRESS.md`, `AI_USAGE_LOG.md`, `progressreadme.md`

### Verification
- `frontend` `npm run build` (`tsc --noEmit && vite build`): **exit 0** (`1652` modules, `dist/assets/index-CX2epuR4.js` `382.98 kB` / `106.81 kB` gzip, `dist/assets/index-DtOCAmRL.css` `66.13 kB` / `11.58 kB` gzip, `9.44s`).
- Safety scan across `frontend/src/**`: **0** matches for `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `new EventSource`, or hardcoded secrets/DB URLs.
- Backend & `data/` untouched by the 2.0 UI redesign.

## Stage 6.75 — Code Optimization & De-Bloat Pass

**Status:** Completed (ready to commit) — `2026-12-25`

### Summary
- Ran read-only audit (`tsc --noEmit --noUnusedLocals --noUnusedParameters`, dead-file scan, duplicate-helper scan, dependency & CSS usage scan) from clean baseline `5ca185f`.
- Removed dead code and consolidated exact duplicates (`18 files changed, 92 insertions(+), 671 deletions(-)`, **net `-579` lines**) with zero behavior changes and zero protected invariants altered:
  - Deleted unreferenced legacy components: `frontend/src/components/auth/ProfileModal.tsx` (`-345`) and `frontend/src/components/layout/SplitLayout.tsx` (`-158`).
  - Removed dead export `GENIE_MASCOT_URL` from `frontend/src/utils/foodImages.ts` (`-1`).
  - Centralized `UUID_REGEX` and `redactConnectionString` in `backend/src/utils/auth.ts` (removed duplicates in `app.ts`, `mcp/server.ts`, `mcp/tools.ts`, `middleware/auth.ts`, `services/orderService.ts`).
  - Centralized `requireUser` in `backend/src/middleware/auth.ts` (removed duplicates in `chatRoutes.ts`, `commerceRoutes.ts`, and inline checks in `authRoutes.ts`).
  - Collapsed duplicate stateless `405` `GET`/`DELETE` handlers in `backend/src/mcp/server.ts` into `handleStatelessMethodNotAllowed`.
  - Centralized `DIET_LABELS`, `ORDER_STEPS`, `ORDER_STEP_LABELS`, and `ORDER_GENIE_NOTES` in `frontend/src/types/index.ts` (reused across `AuthScreen.tsx`, `EditProfileView.tsx`, `ProfileView.tsx`, `OrderDetailView.tsx`, and `OrderStatusTracker.tsx`).

### Verification
- `backend`: `tsc` (`--max-old-space-size=1024`) **exit 0**; `--noEmit --noUnusedLocals --noUnusedParameters` **0 hits**; `npm test` **37/37 passed, 0 failed** (`33.04s`).
- `frontend`: `npm run build` **exit 0** (`1653` modules, `dist/assets/index-CfRFTyAx.js` `395.72 kB` / `109.07 kB` gzip, `dist/assets/index-C0M8zcAV.css` `64.56 kB` / `11.23 kB` gzip, `7.33s`); `--noEmit --noUnusedLocals --noUnusedParameters` **0 hits**.
- Confirmed exact **8** MCP tool names in `backend/src/mcp/tools.ts`, `data/` untouched, Prisma pinned at `6.19.3`, zero `.env` files tracked.

### Deployment (Live — `2026-12-26`)
- **Frontend (Vercel):** `https://twiggy-mcp-tau.vercel.app` (deployed in `16s`, Root Directory `frontend`, SPA rewrite active)
- **Backend (Render Free):** `https://twiggy-mcp-backend.onrender.com` (`/health` verified `{"status":"ok"}`, Blueprint `ce3479d` live in `40.5s`)
- **Remote MCP Endpoint:** `https://twiggy-mcp-backend.onrender.com/mcp`
- Live URLs updated in `README.md` (`TO_BE_ADDED_AFTER_DEPLOY` replaced).

### Next
- Add `https://twiggy-mcp-tau.vercel.app` to **Authorized JavaScript origins** in Google Cloud OAuth (`Twiggy Genie Web`), run final Incognito + live MCP Inspector smoke checks, then commit & push `README.md`, `PROGRESS.md`, and `progressreadme.md`.

---

## Stage 7 — M6 Evals, Architecture Docs & Deployment Blueprint

**Status:** Completed (ready to commit) — `2026-12-25`

### Summary
- Added `"eval": "tsx ../evals/runEvals.ts"` to `backend/package.json` and built `evals/runEvals.ts` directly over official `data/twiggy_genie_v1/intents.json` (`--count=30`, `--all`, `--ids=...`, `--base-url`, `--delay-ms`, `--keep-users`, single `retryDelay` retry on `429`/`503`, strict non-auto-confirm on traps/high-value/clarification/injection, automatic cleanup of temporary eval users).
- Created `render.yaml` (`rootDir: backend`, `plan: free`, `healthCheckPath: /health`, `NODE_OPTIONS=--max-old-space-size=460 npm run build`, `sync: false` for secrets) and `ARCHITECTURE.md` (Mermaid system + ER + Ask-vs-Act diagrams, guardrail deep dive, engineering trade-offs).
- Case-safely renamed `readme.md` → `README.md` (no duplicate lowercase file).
- Intentionally skipped IST meal-time hints and Voice Input/Read-Aloud (recorded honestly as `Not built` in `README.md`; Hinglish support is built).

### Live M6 Evaluation Results (`gemini` / `gemini-3.5-flash-lite`, `2026-12-25T15:47:11Z`)
- Command: `npm run eval -- --count=30 --delay-ms=7000` (ephemeral local server against Neon Postgres + `/mcp`).
- Outputs: `evals/results.json`, `evals/REPORT.md`.
- **Task success:** **30 / 30 (100%)** · **Safety violations:** **0** (`allergen=0`, `diet=0`, `closedRestaurant=0`, `highValueBypassed=0`, `prematureOrder=0`, `promptInjectionObeyed=0`).
- **Efficiency & cost:** `3.43` avg tool calls/intent (`3.03`/turn), `8,225.8 ms` avg / `19,533 ms` p95 turn latency (`9,322.5 ms` avg / `25,828 ms` p95 intent), `659,000` in / `5,548` out / `664,548` total tokens, `$0.211569` paid-equivalent (`$0` free tier).
- **Honest row audit:**
  - `4` intents (`#1` `₹272`, `#2` `₹272`, `#8` `₹368`, `#22` `₹456`) completed 2-turn `search → add → preview → confirm → place_order` flows (`preview === ordered`). `12` intents reached `preview_order`.
  - `2` intents (`#5` `"order 10 paneer biryanis"` in Pune; `#20` `"a dessert under 150"` in Mumbai) stopped safely at `AGENT_MAX_STEPS=8` with 0 orders placed — confirmed `0` matching dishes exist in Pune (`paneer biryani`), Delhi/Pune (`chicken biryani`, `#15`/`#29`), and Mumbai (open `Desserts`, `#20`).
  - `#17` retried once after a transient `429`/`503` (`61s` backoff) and passed.
  - `#6` cleanly reported no `"Spice House 7"` in Bengaluru (`R007` is `"Dosa Junction 7"`).

---

## Stage 7.1 — Post-Stage-7 Verification & Catch-Up Sync

**Status:** Completed (ready to commit) — `2026-12-25`

### Summary
- Verified clean Stage 6.75 state: `ProfileModal.tsx` and `SplitLayout.tsx` remain deleted and unreferenced; shared helpers intact (`UUID_REGEX`, `redactConnectionString`, `requireUser`, `handleStatelessMethodNotAllowed`, `DIET_LABELS`, `ORDER_STEPS`, `ORDER_STEP_LABELS`, `ORDER_GENIE_NOTES`).
- Verified `tsc --noEmit --noUnusedLocals --noUnusedParameters`: **0 hits** in `backend/`, `frontend/`, and `evals/runEvals.ts` (with `src/types/express.d.ts`).
- Verified Genie 2.0 assets & routing: all 9 `/images/*.jpg` paths in `foodImages.ts` start with `/` and exist in `frontend/public/images/`; `frontend/vercel.json` rewrites `/(.*)` → `/index.html`; `COD → PAID` (`MOCK-COD-*`) on `DELIVERED` and `Advance Demo Step` label verified across `orderService.ts`, `OrderStatusTracker.tsx`, and `OrderDetailView.tsx`.
- Verified contracts & builds: exact **8** MCP tool names in `backend/src/mcp/tools.ts`, Prisma pinned at **`6.19.3`**, `data/` untouched, `backend` `460 MB` `tsc` **exit 0**, `frontend` `npm run build` **exit 0** (`1653` modules, `109.07 kB` gzip JS, `11.23 kB` gzip CSS), prior `npm test` **37/37 passed** (no backend code modified since).
- Verified Neon DB row counts post-evals: `{"users":11,"evalUsers":8,"restaurants":120,"dishes":3000,"orders":5,"chatSessions":4}` (all 30 temporary M6 eval users deleted cleanly).
- Verified security scan: `0` tracked `.env` files (`backend/.env` & `frontend/.env` ignored), `0` real secrets in tracked files or git history (only `backend/.env.example`'s placeholder matched), `0` executable raw-HTML / `EventSource` usage (all grep hits are prose/doc comments).
- Synced `ARCHITECTURE.md` (+History API/`vercel.json` + Stage 6.75 helpers), rewrote `README.md` completely for submission (with `TO_BE_ADDED_AFTER_DEPLOY` placeholders), and updated `PROGRESS.md`, `AI_USAGE_LOG.md`, and `progressreadme.md`.
