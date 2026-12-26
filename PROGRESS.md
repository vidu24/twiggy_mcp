# Progress

- Completed: Stage 1 (Repo hygiene, backend init w/ Prisma v6, deterministic dataset [120 restaurants / 3,000 dishes / 40 intents], schema, config, decoupled seed script)
- Completed: Stage 2 (M1 Auth, User Profile, reusable Bearer auth helper, POST /api/eval/token, demo user seed, auth integration tests)
- Completed: Stage 3 (M2 Commerce API, M5 Code-Level Guardrails, geo/ETA helper, confirmation & lifecycle engine, unit + integration tests)
- Completed: Stage 4 (M3 Streamable HTTP MCP Server at /mcp, exact 8 typed tools, atomic cart mutation helper, MCP SDK + raw HTTP integration tests)
- Completed: Stage 5 (M4 Genie Agent over /mcp, G1 SSE streaming + tool trace, code-level confirmation gate, Gemini @google/genai + optional OpenAI-compat fallback, G2 preference memory, G3 live order SSE, deterministic tests)
- Completed: Stage 6 (Frontend React + Vite + Tailwind app)
- Completed: Stage 6.25 (Official twiggy_genie_v1 dataset audit, seed mappers w/ --reset-catalog, CITY_CENTERS alignment, sanitizer hardening, dynamic test fixtures, Neon re-seed & 35/35 passing tests)
- Completed: Stage 6.5 (Session isolation/logout cleanup, top-bar 6-city Location switcher w/ geolocation, read-only Profile view/edit split, tool-efficiency & step-limit preview fallback, natural confirmation phrasing incl. "do it", backward-compatible simulated UPI/CARD/COD payments, optional Google Sign-In; 37/37 tests passing + live 2-turn "do it" check)
- Completed: Twiggy Genie 2.0 UI/UX Redesign (Ember #FF5A1F / Saffron #FFB23F / Cream #FFF4E6 / Aubergine #3A2630 / Deep Plum #1F1218 / Leaf #7BE0A0, DM Serif Display + DM Sans, 9 bundled editorial food photographs + bespoke SVG GenieEmblem, redesigned Login, 2-step Signup, AI Genie w/ live MCP dish cards, For You Recommendations, Discover w/ cuisine/price filters, Your Bag + Live Orders Tracker, Profile Dashboard & Warm Cream Edit Profile — zero backend changes)
- Completed: Stage 6.75 (Code optimization & de-bloat pass: deleted 2 dead components & 1 dead export, consolidated duplicate helpers/constants; 18 files, 92 insertions / 671 deletions, net -579 lines; 0 unused locals/params, 37/37 tests passing)
- Completed: Stage 7 & 7.1 (M6 eval harness over official intents.json: 30/30 passed, 0 safety violations; render.yaml, ARCHITECTURE.md, README.md rename/rewrite, full security/DB/helper/asset audit)
- Completed: Deployment (Render Free: https://twiggy-mcp-backend.onrender.com | MCP: /mcp | Vercel: https://twiggy-mcp-tau.vercel.app; live URLs synced in README.md)
- Next: Add Vercel origin in Google Cloud OAuth, run final live Incognito + MCP Inspector smoke test, commit & push README.md
