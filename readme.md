# Twiggy Genie (`twiggy-mcp`)

Food delivery commerce backend, Streamable HTTP MCP server, and Genie web agent.

The app code is in this git repo (`twiggy_mcp/twiggy_mcp` inside the workspace). Stage 1 is the backend scaffold, Prisma schema, and a deterministic stand-in catalog. Official portal files were not available, so `data/` is generated and the seed mappers are the only place that knows column names.

## Stage 1 status

- Repo ignores `.env`, `node_modules`, and build output. Secrets live only in `backend/.env`, which is not created or committed.
- Backend: Node.js, Express, TypeScript, Zod, Prisma 6 (`url = env("DATABASE_URL")` in `schema.prisma`).
- Dataset: 120 restaurants, 3,000 dishes, 40 intents. Prompt-injection text is stored raw in restaurant descriptions.
- No auth routes, MCP server, or chat agent yet.

## Layout

```text
backend/          Express + Prisma app
  prisma/         schema, dataset generator, seed
  src/config/     env validation and Prisma client
data/             restaurants, dishes, intents (JSON + CSV)
frontend/         placeholder until Stage 6
PROGRESS.md       stage handoff
AI_USAGE_LOG.md   fill in after each stage
```

## Dataset

From `backend/`:

```bash
npm install
npm run generate:data
```

`generate:data` uses a fixed mulberry32 seed, so a second run rewrites the same bytes. `prisma/seed.ts` reads `data/restaurants.json` and `data/dishes.json` through `mapRestaurant` and `mapDish`. Swap official columns there later. The seed upserts by id and does not sanitize descriptions.

## Database

1. Copy `backend/.env.example` to `backend/.env`.
2. Paste a Neon Postgres URL into `DATABASE_URL` and set `JWT_SECRET` to at least 16 characters.
3. From `backend/`:

```bash
npm run prisma:push
npm run seed
```

`prisma:push` generates the Prisma 6 client and syncs the schema. `seed` prints restaurant, closed, injection, and per-diet dish counts.

Do not upgrade this package to Prisma 7. That release removes `url` from `schema.prisma` and asks for a driver adapter.

## Next

Stage 2: signup, login, profile, and `POST /api/eval/token`.
