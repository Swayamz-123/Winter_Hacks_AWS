# Blanket Run — System Architecture (Phase 0 & Target Design)

## 1. Phase 0 Repository Inspection Summary

### Existing Structure & Stack
- **Frontend (`frontend/`)**: React 19, TypeScript 5.9, Vite 7, React Router 7 (`react-router-dom`), TanStack Query 5 (`@tanstack/react-query`), Lucide React (`lucide-react`). Tailwind CSS is not installed; clean modular CSS is used in `src/index.css`.
- **Backend (`backend/`)**: Node.js 26 (Docker `node:26-bookworm-slim`), Express 5, TypeScript 5.9 (strict mode), Zod 4, Helmet, CORS, dotenv, Vitest 3, Supertest 7, ESLint, Prettier.
- **Local Orchestration (`compose.yaml`)**: Runs `backend` (port `3000`, `tsx watch`) and `frontend` (port `5173`, `vite --host 0.0.0.0`) with bind mounts and named `node_modules` volumes.

### Missing Dependencies & Additions by Phase
| Phase | Component | Additions |
| :--- | :--- | :--- |
| **Phase 1** | Backend & Docker | `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`, `dynamodb-local` container + persistent volume |
| **Phase 2** | Backend Business Logic | Transactional services, Haversine allocation engine, idempotency middleware, audit logger |
| **Phase 3** | Frontend Features | Feature folders (`auth`, `inventory`, `centers`, `shelters`, `allocations`, `pickups`, `dashboard`) |
| **Phase 4** | AWS Cloud Deployment | `aws-jwt-verify` (Cognito JWTs), `@codegenie/serverless-express` (Express 5 + Lambda HTTP API check), AWS SAM `template.yaml`, `amplify.yml` |

### Key Compatibility Notes & Risks
1. **Express 5 + Lambda Adapter**: Before Phase 4 deployment, verify `@codegenie/serverless-express` compatibility with Express 5 request/response signatures and API Gateway HTTP API (`payloadFormatVersion: "2.0"`) under Node.js 26.
2. **DynamoDB Transaction Constraints**: `TransactWriteItems` supports at most 100 items per transaction and **cannot target the same primary key item twice in one transaction** (for example, allocation confirmation touches distinct keys across `Inventory`, `ShelterDemand`, `PickupTasks`, and `Operations`).
3. **Local vs. Cloud Endpoint Separation**: Local Docker uses `DYNAMODB_ENDPOINT=http://dynamodb-local:8000` with dummy credentials; AWS Lambda omits `DYNAMODB_ENDPOINT` and uses its IAM execution role.
4. **Dev Auth Safety**: Local development auth (`AUTH_MODE=dev`) must be rejected at startup if `NODE_ENV=production`.

---

## 2. Target AWS Architecture

```text
React + Vite SPA (AWS Amplify Hosting)
        │  HTTPS + Cognito JWT
        ▼
Amazon API Gateway (HTTP API)
        │  JWT Authorizer / Lambda Proxy
        ▼
AWS Lambda (Node.js 26 + Express 5 + serverless-express)
        │  AWS SDK v3 (TransactWriteItems / Query)
        ▼
Amazon DynamoDB (ap-south-1)
  ├── Centers
  ├── Shelters
  ├── Inventory
  ├── ShelterDemand
  ├── PickupTasks (GSIs: OpenPickupsByRegion, VolunteerAssignments, ShelterHistory, CenterPickups)
  └── Operations (TTL on expiresAt + DynamoDB Streams → CloudWatch Audit Consumer)
```

---

## 3. Exact Implementation Phases

- **Phase 0 (Done)**: Repository inspection, risk assessment, architecture & schema documentation.
- **Phase 1 (Current)**: DynamoDB Local in Docker Compose, environment schema, DynamoDB DocumentClient, table bootstrapper, repositories, and Phase 1 tests.
- **Phase 2**: Auth/RBAC middleware, inventory receiving/write-off invariants, Haversine allocation engine, concurrency-safe pickup state machine, dynamic demand reallocation, idempotency.
- **Phase 3**: Role-based frontend dashboards (`ADMIN`, `CENTER_MANAGER`, `SHELTER_COORDINATOR`, `VOLUNTEER`) and API integration.
- **Phase 4**: Cognito User Pool + groups, AWS SAM/CloudFormation (`ap-south-1`), Lambda handler, DynamoDB Streams handler, CloudWatch logs, Amplify Hosting config.
- **Phase 5**: 50-request simultaneous claim concurrency test (local + real AWS DynamoDB), security checks, demo scenarios.
