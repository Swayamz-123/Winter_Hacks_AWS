# Winter_Hacks_AWS
A repository for Winter Hacks co-powered by amazon web services

## Generic Full-Stack Docker Development Foundation

This repository provides a clean, reusable full-stack development setup using Docker Compose, React + TypeScript + Vite on the frontend, and Node.js 26 + Express 5 + TypeScript on the backend.

### Project Structure

- `frontend/` — React, TypeScript, Vite, React Router, TanStack Query, Lucide React
- `backend/` — Node.js 26, Express 5, TypeScript, Zod, Helmet, CORS, dotenv, Vitest, Supertest
- `compose.yaml` — Local Docker development orchestration with hot reload and named `node_modules` volumes

### Prerequisites

- Docker Desktop (with Docker Compose v2)
- Node.js & npm (for running local scripts or tests outside Docker)

### Quick Start (Docker Compose)

1. Start both services:

```powershell
docker compose up --build -d
```

2. Check container status:

```powershell
docker compose ps
```

3. Verify endpoints:
   - Frontend: http://localhost:5173
   - Backend health check: http://localhost:3000/api/v1/health

4. Stop services:

```powershell
docker compose down
```

### Local Scripts (Without Docker)

#### Backend (`backend/`)
- `npm run dev` — Start development server with `tsx watch`
- `npm run build` — Compile TypeScript to `dist/`
- `npm run start` — Run compiled server (`dist/server.js`)
- `npm run typecheck` — Run TypeScript type checking
- `npm test` — Run Vitest + Supertest suite
- `npm run lint` — Run ESLint

#### Frontend (`frontend/`)
- `npm run dev` — Start Vite dev server
- `npm run build` — Type-check and build production bundle
- `npm run preview` — Preview production build locally
- `npm run lint` — Run ESLint

### Extending with AWS Services Later

Once the Winter Hacks problem statement is finalized:
- Add AWS SDK clients (`@aws-sdk/client-*`) inside `backend/src/services/` and validate any new AWS configuration variables in `backend/src/config/env.ts`.
- Add new domain routes, controllers, and Zod validators under `backend/src/`.
- Add corresponding frontend feature pages, hooks, and API service modules under `frontend/src/`.

