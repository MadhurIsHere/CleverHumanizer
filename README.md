# CleverHumanizer Full-Stack App

Full-stack AI writing & forensics workspace featuring an Express + Prisma backend (`server/`) and React + Vite + TypeScript frontend (`client/`).

## Features

- **AI Humanizer**: Casual, Deep, and Academic modes backed by a multi-stage humanization pipeline (Gemini LLM + anti-detection contrast scrubbing, contraction injection, and burstiness shaping) with parallel chunking up to **10,000 words** per request.
- **AI Content Detector**: Sentence-level AI probability highlighting and overall human/AI gauge up to **10,000 words** per request.
- **AI Image Detector**: Binary/EXIF/pixel forensics plus optional Gemini Vision inspection.
- **Paraphraser, Grammar Checker & Writing Tools**: Multi-tone paraphrasing, grammar analysis, specialized writer workflows, and shareable read-only views.
- **Embeddable `/v1/` Widgets & Accounts**: Cookie/JWT auth, history, and embed widget sessions (up to **5,000 words** per widget request, **50,000** words allowance).

## Local Setup

1. Install dependencies:
   ```bash
   npm run install:all
   ```
2. Configure environment variables:
   ```bash
   cp server/.env.example server/.env
   ```
   Fill in `GEMINI_API_KEY` (and set a strong `JWT_SECRET`).
3. Push database schema and seed showcase data:
   ```bash
   npm run db:push
   npm run db:seed
   ```
   Demo login seeded by default: `demo@cleverhumanizer.ai` / `DemoPass123!`.
4. Run development servers (`http://localhost:5173` client + `http://127.0.0.1:4000` API):
   ```bash
   npm run dev
   ```

## Production Hosting Notes

The Express server automatically serves `client/dist` when built:

- **Build command**:
  ```bash
  npm run install:all && npm run build && npm run db:push
  ```
- **Start command**:
  ```bash
  npm start
  ```
- **Environment variables on host**:
  - `PORT` (provided by most PaaS platforms, defaults to `4000`)
  - `CLIENT_ORIGIN` (your deployed `https://...` domain)
  - `DATABASE_URL` (`file:./dev.db` for local/persistent disk SQLite; switch `provider` in `server/prisma/schema.prisma` if using hosted PostgreSQL on an ephemeral filesystem)
  - `JWT_SECRET`
  - `AI_PROVIDER` (`auto` | `gemini` | `openai` | `local`)
  - `GEMINI_API_KEY`
  - `AI_MODEL` (optional, e.g. `gemini-3.5-flash-lite`)
