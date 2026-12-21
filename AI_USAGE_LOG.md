# AI usage log

| Stage | Date | IDE / AI Tool | What Was Generated | What I Reviewed / Changed |
| --- | --- | --- | --- | --- |
| 1 | 2026-12-21 | Antigravity (Gemini Helium) | Repo hygiene (`.gitignore`, `backend/.env.example`), Express + TS + Prisma v6 (`6.19.3`) backend scaffold, `schema.prisma`, `env.ts`/`db.ts` config, deterministic dataset generator (`120` restaurants, `3,000` dishes, `40` intents), decoupled idempotent `seed.ts` | Generated Prisma v6 client and dataset (`data/` JSON + CSV, verified byte-for-byte determinism and CSV escaping); added `import "dotenv/config"` to `seed.ts`; validated schema, strict TS build, and gitignore safety; configured Neon Postgres `backend/.env`, ran `npm run prisma:push` (`2.68s`) and `npm run seed` (`120` restaurants, `24` closed, `10` injected, `3,000` dishes: `veg: 1680, nonveg: 840, jain: 240, eggetarian: 240`) |
