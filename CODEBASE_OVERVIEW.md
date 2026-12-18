# Blanket Run — Codebase Overview

## What this project does

Blanket Run is a winter-relief distribution system. It tracks donation inventory at collection centers, shelter demand, supply allocations, and volunteer deliveries.

## Main flow

1. Collection centers receive blankets, jackets, or sweaters.
2. Shelters register demand for those item types.
3. An admin uses allocation suggestions to match demand with nearby available stock.
4. Confirming an allocation creates an `OPEN` pickup and atomically updates inventory and demand.
5. A volunteer claims the pickup, collects it, and marks it delivered.
6. Each delivery moves stock through the inventory counters and creates audit records.

Inventory moves as:

`available -> reserved -> in transit -> distributed`

## Repository layout

- `frontend/` — React 19 + Vite SPA. It uses React Router, TanStack Query, and role-specific dashboards.
- `backend/` — Express 5 + TypeScript API. It uses Zod validation, AWS SDK v3, and DynamoDB.
- `infra/template.yaml` — AWS SAM infrastructure: Cognito, API Gateway, Lambda, DynamoDB, and DynamoDB Streams.
- `compose.yaml` — Local Docker setup with frontend, backend, and DynamoDB Local.
- `docs/` — Detailed architecture, API, database, AWS, testing, and business-rule documentation.

## Roles

- `ADMIN` — manages centers and shelters, reviews allocation suggestions, and handles over-allocation.
- `CENTER_MANAGER` — updates inventory and monitors pickups from assigned centers.
- `SHELTER_COORDINATOR` — maintains shelter demand and sees affected allocations.
- `VOLUNTEER` — finds open pickups, claims them, and records collection/delivery.

## Backend architecture

The request path is:

`Route -> Zod validator -> auth/RBAC middleware -> controller -> service -> repository`

Important implementation areas:

- `backend/src/app.ts` — Express middleware and `/api/v1` route setup.
- `backend/src/routes/` — API endpoints.
- `backend/src/services/` — business rules and DynamoDB transactions.
- `backend/src/repositories/` — DynamoDB queries and key access.
- `backend/src/services/allocation.engine.ts` — Haversine-based, read-only allocation suggestions.
- `backend/src/services/pickup.service.ts` — pickup state machine and inventory transitions.
- `backend/src/services/demand.service.ts` — remaining-demand and over-allocation logic.

Pickup states are:

`OPEN -> CLAIMED -> COLLECTED -> DELIVERED`

They can also become `CANCELLED` before physical collection.

## Frontend architecture

`frontend/src/App.tsx` defines public pages and the protected dashboard. `DashboardPage.tsx` selects a role-specific dashboard:

- Admin
- Collection center manager
- Shelter coordinator
- Volunteer

The frontend stores the bearer token in `localStorage`, attaches it through `apiClient.ts`, and uses TanStack Query for server data.

## Data and concurrency

DynamoDB uses six tables: centers, shelters, inventory, shelter demand, pickup tasks, and operations.

Critical writes use `TransactWriteItems` so inventory, demand, pickups, and audit records remain consistent. Conditional expressions and item versions prevent concurrent claims or stale stock updates. Idempotency keys allow safe retries of allocation and pickup mutations.

The operations table stores:

- immutable audit events,
- idempotency responses,
- TTL-backed temporary records.

## Local vs AWS

Local development uses Docker Compose, DynamoDB Local, and dev auth tokens. AWS deployment uses Cognito for authentication and an Express app running behind API Gateway and Lambda. DynamoDB operations stream audit events to CloudWatch.

## Run locally

```powershell
docker compose up --build -d
docker compose ps
```

Open:

- Frontend: `http://localhost:5173`
- Backend health: `http://localhost:3000/api/v1/health`
- DynamoDB: `http://localhost:8000`

Full setup details are in [start.md](start.md). AWS deployment details are in [docs/deployment-guide.md](docs/deployment-guide.md).
