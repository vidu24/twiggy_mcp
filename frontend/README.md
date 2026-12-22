# Twiggy Genie — Frontend Web App

React 19 + Vite 6 + TypeScript + Tailwind CSS v4 frontend for Twiggy Genie (`twiggy-mcp`).

## Features

- **Auth & Demo Accounts:** Log in / sign up with `localStorage` JWT handling (`try/catch` safe for incognito) and one-click demo logins (`veg.demo@twiggy.local` & `nonveg.demo@twiggy.local`).
- **G1 Streaming Genie Chat & Tool Trace:** Fetch-based SSE client (`Authorization: Bearer <token>`, no `EventSource` query tokens) streaming live tokens and collapsible MCP tool-call traces (`name`, status badge, `ms`, args/result JSON).
- **G2 Preference Memory:** Empty-chat "Order Again?" card loaded from `GET /api/profile/memory` (re-filtered against current diet/allergens/open status).
- **G3 Live Order Tracking:** Deduplicated `GET /api/orders/:id/stream` SSE connections updating the Orders step tracker and pushing live status cards inline into chat.
- **Safe Rendering:** Pure React-element `SafeText` formatter (zero `dangerouslySetInnerHTML` / raw HTML).
- **Live Cart & Browse:** Synchronized cart edits (`+`/`-`/remove/clear, `> ₹2,000` warning, Preview button) and restaurant/menu inspector with safety badges and prompt-injection shield pills.

## Local Development

1. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
   Defaults to `VITE_API_BASE_URL=http://localhost:4000`. If left empty locally, Vite proxies `/api`, `/health`, and `/mcp` to `http://localhost:4000`.
2. Install dependencies and start dev server:
   ```powershell
   npm install
   npm run dev
   ```
   Open `http://localhost:5173`. (Keep the backend running on `http://localhost:4000`.)

## Build

```powershell
npm run build     # tsc --noEmit && vite build -> dist/
npm run preview   # preview production bundle locally
```

## Deploy to Vercel

- Set **Root Directory** to `frontend`.
- Set **Environment Variable** `VITE_API_BASE_URL` to your deployed backend URL (e.g., `https://<your-backend>.onrender.com`, no trailing slash).
- `vercel.json` already configures the SPA fallback rewrite to `/index.html`.
