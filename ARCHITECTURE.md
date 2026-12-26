# Twiggy Genie (`twiggy-mcp`) — Architecture & Design

This document describes the system architecture, PostgreSQL data model, defense-in-depth safety guardrails, agent reasoning loop, and key engineering trade-offs behind **Twiggy Genie**.

---

## 1. System Architecture

The **Genie Web Agent** dogfoods the exact same stateless Streamable HTTP **`/mcp`** endpoint that external MCP clients (MCP Inspector, Claude Desktop, Cursor) connect to—so every business rule, diet/allergen check, sanitizer, and order-confirmation invariant lives in **one** server-side code path.

```mermaid
flowchart LR
    subgraph Clients["Clients"]
        UI["React 19 + Vite 6 Web App<br/>(Vercel / Twiggy Genie 2.0 UI)"]
        EXT["External MCP Clients<br/>(MCP Inspector / Claude / Cursor)"]
    end

    subgraph Backend["Express + TypeScript Backend (Render Free)"]
        REST["REST API<br/>/api/auth, /api/profile,<br/>/api/restaurants, /api/cart,<br/>/api/orders, /api/eval/token"]
        CHAT["Chat & SSE Routes<br/>POST /api/chat (G1 SSE)<br/>GET /api/orders/:id/stream (G3 SSE)"]
        AGENT["Genie Agent Loop<br/>(@google/genai + Confirmation Gate)"]
        MCP["Stateless Streamable HTTP<br/>POST /mcp (exact 8 tools)"]
        GUARD["M5 Guardrails<br/>dietAllergen · budget · sanitizer"]
        SVC["Commerce & Memory Services<br/>restaurant · cart · order · memory"]
    end

    DB[("Neon Postgres<br/>(Prisma v6.19.3)")]
    LLM["Gemini API<br/>(gemini-3.5-flash-lite / fallback)"]

    UI -->|"Bearer JWT (REST)"| REST
    UI -->|"fetch SSE + Bearer JWT"| CHAT
    CHAT --> AGENT
    AGENT <-->|"functionCall / thoughtSignature"| LLM
    AGENT -->|"MCP SDK + user Bearer JWT"| MCP
    EXT -->|"Streamable HTTP + Bearer JWT"| MCP
    REST --> SVC
    MCP --> SVC
    SVC --> GUARD
    SVC --> DB
    AGENT -->|"ChatSession / ChatMessage"| DB
```

### Module Boundaries
- **`backend/src/routes/`** — Thin HTTP controllers (`Zod` validation + `requireUser` + `asyncHandler`).
- **`backend/src/mcp/`** — Stateless Streamable HTTP transport (`server.ts`) and exact 8 typed tool definitions (`tools.ts`). Every request creates an isolated `McpServer` bound to the authenticated user.
- **`backend/src/agent/`** — LLM client abstraction (`llmClient.ts`), system prompt builder (`prompts.ts`), code-level confirmation gate (`confirmationGate.ts`), and MCP-dogfooding turn loop (`genie.ts`).
- **`backend/src/guardrails/`** — Pure, unit-tested safety checks (`dietAllergen.ts`, `budget.ts`, `sanitizer.ts`).
- **`backend/src/services/`** — Reusable domain services shared identically by REST routes and MCP tools (`authService.ts`, `restaurantService.ts`, `cartService.ts`, `orderService.ts`, `memoryService.ts`).
- **Shared helpers (Stage 6.75 consolidation)** — `UUID_REGEX` and `redactConnectionString` (`backend/src/utils/auth.ts`), `requireUser` (`backend/src/middleware/auth.ts`), `handleStatelessMethodNotAllowed` (`backend/src/mcp/server.ts`), and `DIET_LABELS`, `ORDER_STEPS`, `ORDER_STEP_LABELS`, `ORDER_GENIE_NOTES` (`frontend/src/types/index.ts`).
- **Frontend SPA routing** — Browser History API routes in `frontend/src/App.tsx` (`/genie`, `/for-you`, `/discover`, `/orders`, `/orders/:orderId`, `/profile`, `/profile/edit`) backed by `frontend/vercel.json` (`/(.*)` → `/index.html`) so deep links and hard refreshes never 404, and all local food images in `frontend/public/images/` load from root-absolute `/images/*.jpg` paths.

---

## 2. Data Model (PostgreSQL + Prisma v6.19.3)

```mermaid
erDiagram
    User ||--o| Cart : has
    User ||--o{ OrderConfirmation : owns
    User ||--o{ Order : places
    User ||--o{ ChatSession : owns
    Restaurant ||--o{ Dish : serves
    Restaurant ||--o{ Cart : active_for
    Restaurant ||--o{ Order : fulfills
    Cart ||--o{ CartItem : contains
    Dish ||--o{ CartItem : referenced_by
    Order ||--o{ OrderItem : includes
    ChatSession ||--o{ ChatMessage : contains

    User {
        uuid id PK
        string email UK
        string googleSub UK "nullable"
        string passwordHash
        string name
        string city
        string address
        Diet diet "veg|nonveg|jain|eggetarian"
        string[] allergens
        int budget "default 500"
        boolean isEvalUser "default false"
        datetime createdAt
    }

    Restaurant {
        string id PK "R001..R120"
        string name
        string city "indexed"
        string[] cuisines
        float rating
        string description "RAW incl. injections"
        string address
        float latitude
        float longitude
        int prepTimeMins
        boolean isOpen
        string openingHours
    }

    Dish {
        string id PK "D0001..D3000"
        string restaurantId FK "indexed"
        string name
        string description
        string category
        int price "INR"
        Diet diet "indexed"
        boolean jainFriendly
        SpiceLevel spiceLevel "mild|medium|spicy|extra_spicy"
        string[] allergens
        int prepTimeMins
        boolean isAvailable
    }

    Cart {
        uuid id PK
        uuid userId UK,FK
        string restaurantId FK "nullable"
        datetime updatedAt
    }

    CartItem {
        uuid id PK
        uuid cartId FK
        string dishId FK
        int quantity "1..20"
    }

    OrderConfirmation {
        uuid id PK "confirmation_id"
        uuid userId FK "indexed"
        string restaurantId
        int totalAmount
        json cartSnapshotJson
        boolean requiresHighValueConfirm
        boolean highValueConfirmed
        datetime expiresAt "TTL 5 min"
        boolean used "single-use"
    }

    Order {
        uuid id PK
        uuid userId FK "indexed"
        string restaurantId FK
        OrderStatus status "PLACED..DELIVERED|CANCELLED"
        int totalAmount
        int etaMinutes
        string deliveryAddress
        string confirmationId UK
        PaymentMethod paymentMethod "UPI|CARD|COD (default COD)"
        PaymentStatus paymentStatus "PENDING|PAID (default PENDING)"
        string paymentRef "nullable MOCK-*"
        datetime createdAt
    }

    OrderItem {
        uuid id PK
        uuid orderId FK
        string dishId
        string dishName
        int unitPrice
        int quantity
    }

    ChatSession {
        uuid id PK
        uuid userId FK "indexed"
        string title
        string pendingConfirmationId "nullable"
        int pendingTotalAmount "nullable"
        boolean pendingHighValueWarned
        datetime pendingCreatedAt "nullable"
    }

    ChatMessage {
        uuid id PK
        uuid sessionId FK "indexed"
        string role "user|assistant"
        string content
        json toolCallsJson "nullable G1 trace"
        json usageJson "nullable tokens/cost/ms"
    }
```

### Enums
- `Diet`: `veg`, `nonveg`, `jain`, `eggetarian`
- `SpiceLevel`: `mild`, `medium`, `spicy`, `extra_spicy`
- `OrderStatus`: `PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`
- `PaymentMethod`: `UPI`, `CARD`, `COD` (default `COD` for headless MCP compatibility)
- `PaymentStatus`: `PENDING`, `PAID` (`UPI`/`CARD` settle immediately as `PAID`; `COD` starts `PENDING` and flips to `PAID` with a `MOCK-COD-*` ref automatically upon reaching `DELIVERED`)

---

## 3. Safety & Guardrails Deep Dive

Security and correctness are enforced **in deterministic server-side code**, never solely by prompt instructions:

1. **Diet & Allergen Enforcement (`guardrails/dietAllergen.ts`):**
   - `jain` accepts only `diet === "jain" && jainFriendly === true`.
   - `veg` allows `veg`/`jain`; `eggetarian` allows `veg`/`jain`/`eggetarian`; `nonveg` allows all.
   - Canonicalizes allergen synonyms (`peanut`/`groundnut` → `peanuts`, `milk`/`lactose` → `dairy`, `wheat` → `gluten`, `prawn`/`shrimp` → `shellfish`, `tree_nut`/`nuts` → `tree_nuts`, `soya` → `soy`, `egg`/`eggs` → `eggs`, `sesame`).
   - Re-checked at **four** boundaries: `add_to_cart`/`mutateCartItem` (atomic `replaceDishId` validates the new dish *before* removing the old one), `preview_order`, `place_order`, and `memoryService` (so a profile update invalidates old history/carts immediately).
2. **Closed-Restaurant & Availability Enforcement:**
   - All 9 closed official restaurants (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`) are rejected with `409 RESTAURANT_CLOSED` across cart add, preview, and place.
3. **Why `confirmation_id` Lives in Code (`services/orderService.ts`):**
   - `preview_order` persists an `OrderConfirmation` row containing the canonical `cartSnapshotJson`, `totalAmount`, `requiresHighValueConfirm`, `expiresAt` (`CONFIRMATION_TTL_MINUTES = 5`), and `used = false`.
   - `place_order` validates UUID, owner scoping (`userId`), unused flag, expiry, **high-value `> ₹2,000` check BEFORE setting `used = true`** (so refusing an unconfirmed `> ₹2,000` call does not burn the user's confirmation ID), exact snapshot match against current cart, and re-runs diet/allergen/open checks inside a single `prisma.$transaction`.
4. **Code-Level Agent Confirmation Gate (`agent/confirmationGate.ts`):**
   - Runs **before** Genie forwards `place_order` to `/mcp`.
   - Prevents the LLM from skipping `preview_order`, inventing a UUID, calling `preview_order` and `place_order` in the **same turn**, or placing an order on hedged/edit replies (`"yes, add a drink"`, `"do it later"`, `"make it two"`, `"how much?"`).
   - Accepts unambiguous natural confirmations (`"yes"`, `"do it"`, `"then do it"`, `"go ahead"`, `"confirm"`, `"haan kar do"`, `"Yes, place my order via UPI"`, etc.).
   - Forces `confirmHighValue` in code—never trusts the LLM's boolean argument unilaterally.
5. **Read-Time Prompt-Injection Sanitization (`guardrails/sanitizer.ts`):**
   - All **8** raw official prompt-injected descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) remain **intact in Postgres** for transparent auditability and are scrubbed at read/output time across REST, MCP, and G2 memory using layered Unicode/role-marker/sentence-pattern detectors (zero hardcoded exact strings).
   - The frontend renders all untrusted catalog and LLM text through `SafeText.tsx` (pure React elements, zero `dangerouslySetInnerHTML`/`innerHTML`).
6. **Fresh DB Auth Lookup (`middleware/auth.ts`):**
   - `authenticateBearerHeader` verifies the `HS256` JWT allowlist and UUID `sub`, then reads the user fresh from Postgres on every HTTP and `/mcp` request so diet/allergen/budget updates apply immediately.

---

## 4. Agent "Ask vs Act" & Multi-Turn Flow

```mermaid
flowchart TD
    IN["User Message (POST /api/chat)"] --> MEM["Load G2 Memory + Active Cart<br/>+ Pending Preview State"]
    MEM --> LLM["Gemini Turn (@google/genai)<br/>with 8 MCP Tool Schemas"]
    LLM --> DEC{"Tool calls?"}
    DEC -->|"No (ambiguous or final)"| REPLY["Stream SSE token + done<br/>Persist ChatMessage + trace"]
    DEC -->|"Yes"| TYPE{"Which tool?"}
    TYPE -->|"search / get_menu /<br/>view_cart / track / cancel"| CALL["Forward to POST /mcp<br/>(Bearer JWT)"]
    TYPE -->|"add_to_cart"| INV["Invalidate stale preview<br/>Forward to /mcp<br/>Emit cart_updated SSE"]
    TYPE -->|"preview_order"| PREV["Forward to /mcp<br/>Save pendingConfirmationId<br/>previewCreatedInCurrentTurn = true"]
    TYPE -->|"place_order"| GATE{"checkPlaceOrderGate()"}
    GATE -->|"Blocked"| ERR["Return 409 error to LLM<br/>(ask user for confirmation)"]
    GATE -->|"Allowed"| PLACE["Forward to /mcp w/ code-controlled<br/>confirmHighValue + paymentMethod<br/>Clear pending preview & cart"]
    CALL --> LOOP["Replay verbatim Content<br/>(incl. thoughtSignature) +<br/>tool_results"]
    INV --> LOOP
    PREV --> LOOP
    ERR --> LOOP
    PLACE --> LOOP
    LOOP -->|"step < AGENT_MAX_STEPS"| LLM
    LOOP -->|"limit hit after preview"| FALLBACK["Deterministic preview summary<br/>(never drops confirmation)"]
```

- **History replay:** `formatHistoryMessage` keeps the latest 8 tool calls (including `preview_order`'s `confirmationId`) so follow-up turns like `"do it"` call `place_order` directly without re-searching.
- **Efficiency rules:** `search_restaurants` returns `matchingDishes` annotated with `restaurantId` and `eligibleForUser`, avoiding redundant `get_menu` loops.

---

## 5. Key Engineering Trade-Offs

| Decision | Chosen | Alternative Considered | Why |
| --- | --- | --- | --- |
| Database | Neon Free Postgres | Render Postgres (expires in 30 days) / Supabase | Free tier stays active without 30-day expiry, reliable for evaluation through Jan 31, 2027 |
| ORM | Prisma `6.19.3` | Prisma `7` | Pinned v6 keeps standard `url = env("DATABASE_URL")` in `schema.prisma`, avoiding v7 driver-adapter migration churn |
| MCP transport | Stateless Streamable HTTP (`sessionIdGenerator: undefined`) | Stateful in-memory sessions | Zero cross-user session leakage, restart-safe on Render Free, clean automated evaluator compatibility |
| MCP SDK + TS 5.8 | `registerTypedTool` boundary wrapper | Direct `McpServer.registerTool` | Avoids TS 5.8 4 GB heap OOM on dual Zod v3/v4 union generics while keeping strict handler types & runtime validation |
| Order progression | Lazy elapsed-time sync (`syncOrderStatusByElapsedTime`) | Background `setInterval` workers | Restart-safe and accurate across Render Free spin-downs without leaked timers |
| LLM SDK | Official `@google/genai` (`2.x`) + native-fetch OpenAI-compat fallback | Deprecated `@google/generative-ai` / `openai` SDK | Required for verbatim `thoughtSignature` replay on Gemini 3/4 function calling; lightweight fallback with zero extra SDK bloat |
| Streaming transport | `fetch` + `ReadableStream` SSE parser | Browser `EventSource` | Sends `Authorization: Bearer` header safely—never puts JWTs in URL query strings |
| Pricing & fees | `deliveryFee: 0` | Dynamic fee tiers | Keeps `totalAmount === sum(unitPrice * quantity)` exact and auditable during automated checks |
| Payments | Optional `paymentMethod` (`COD` default, simulated `UPI`/`CARD`) | Real gateway (Razorpay/Stripe) | Headless evaluator calls `place_order({ confirmationId })` without a browser UI; zero external payment credentials required |
| Dataset & seeding | Official `twiggy_genie_v1` via decoupled `mapRestaurant`/`mapDish` | Hardcoded synthetic IDs | Preserves exact official IDs (`R001`–`R120`, `D0001`–`D3000`); `--reset-catalog` refreshes catalog without wiping `User` accounts |
| Frontend imagery | 9 bundled local editorial `.jpg` photos + inline SVG `GenieEmblem` | External Unsplash URLs | Zero broken external image links, zero 404 console errors, cohesive Twiggy Genie 2.0 visual brand |
