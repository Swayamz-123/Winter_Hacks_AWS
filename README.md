# Winter_Hacks_AWS
A repository for Winter Hacks co-powered by amazon web services

## Blanket Run — Full-Stack AWS & Docker Foundation

This repository contains the **Blanket Run** winter relief distribution platform built with React + TypeScript + Vite on the frontend, Node.js 26 + Express 5 + TypeScript on the backend, and Amazon DynamoDB (DynamoDB Local for development).

### Project Structure

- `frontend/` — React, TypeScript, Vite, React Router, TanStack Query, Lucide React
- `backend/` — Node.js 26, Express 5, TypeScript, Zod, Helmet, CORS, AWS SDK v3 (`DynamoDBDocumentClient`), Vitest, Supertest
- `docs/` — Architecture, DynamoDB schema & access patterns, business rules, team workflow, and AWS setup
- `compose.yaml` — Local Docker development orchestration (`frontend`, `backend`, `dynamodb-local`) with hot reload and persistent local DB storage
- `compose.prod.yaml` — Production container configuration (`target: prod`)

### Prerequisites

- Docker Desktop (with Docker Compose v2)
- Node.js & npm (for running local scripts or tests outside Docker)

### Quick Start (Docker Compose)

1. Start all services (`frontend`, `backend`, `dynamodb-local`):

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
   - DynamoDB connectivity check: http://localhost:3000/api/v1/health/db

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
- `npm run db:init` — Idempotently create the 6 Blanket Run tables in DynamoDB Local

#### Frontend (`frontend/`)
- `npm run dev` — Start Vite dev server
- `npm run build` — Type-check and build production bundle
- `npm run preview` — Preview production build locally
- `npm run lint` — Run ESLint

### Teammate Guides

- **Local Docker setup:** [start.md](start.md)
- **AWS deployment runbook (Amplify + SAM + IAM):** [docs/deployment-guide.md](docs/deployment-guide.md)
- **AWS account & security setup:** [docs/aws-setup.md](docs/aws-setup.md)
- **Team Git workflow:** [docs/team-workflow.md](docs/team-workflow.md)

