# Blanket Run — Winter Relief Logistics & Inventory Coordination Platform

**Blanket Run** is an inventory-consistent winter relief distribution platform for coordinating **blankets, jackets, and sweaters** from community collection centers to high-urgency shelters using volunteer pickup runs.

Built for **Winter Hacks (AWS)** using React 19, TypeScript, Express 5, Leaflet, Amazon DynamoDB (`TransactWriteItems` + Streams), Amazon Cognito, Amazon S3, Amazon CloudWatch, and AWS SAM.

- **Live Demo (AWS Amplify):** https://winter-hacks-aws.amplify.app/
- **API Health Check:** https://j5yt7kfhf2.execute-api.ap-south-1.amazonaws.com/api/v1/health
- **AWS Region:** `ap-south-1` (Mumbai)
- **Judge Login:** Use the dedicated test account credentials provided in the hackathon submission form *(do not commit passwords to the repository)*.

---

## 1. Problem Being Solved

During winter relief drives, ad-hoc spreadsheets and chat coordination cause three critical operational failures:
1. **Double-claiming & stock corruption:** Multiple volunteers claim the same pickup or multiple admins allocate the same donated stock simultaneously, resulting in negative or phantom inventory.
2. **Silent over-allocation:** When shelters reduce their requested quantities after bundles are already packed or in transit, uncollected stock sits idle while urgent shelters wait.
3. **Blind logistics:** Volunteers lack distance-aware pickup discovery, and coordinators/admins lack real-time visibility into fulfillment, alerts, and delivery proof.

Blanket Run enforces strict accounting invariants via **DynamoDB ACID transactions**, **optimistic version locking**, **idempotency keys**, **intelligent reallocation recommendations**, **location-aware volunteer discovery**, **idempotent stream-driven notifications**, **live analytics**, and **private S3 proof of delivery**.

---

## 2. System Architecture

```mermaid
flowchart LR
  User["Web App (React 19 + Vite + React Query)"] -->|HTTPS + Cognito ID JWT| APIGW["Amazon API Gateway (HTTP API v2)"]
  User -->|Pre-signed PUT / GET| S3["Amazon S3 (Private Evidence Bucket)"]
  APIGW --> APILambda["AWS Lambda (Node.js 26 + Express 5)"]
  APILambda -->|Verify JWT & Role Groups| Cognito["Amazon Cognito User Pool"]
  APILambda -->|TransactWriteItems + GSI Queries| DDB["Amazon DynamoDB (6 Tables)"]
  DDB -->|NEW_IMAGE Stream| StreamLambda["AWS Lambda (OperationsStreamFunction)"]
  StreamLambda -->|Idempotent PutItem| DDB
  StreamLambda -->|Structured JSON Logs| CW["Amazon CloudWatch Logs & Alarms"]
  StreamLambda -.->|Failed Batch DLQ| SQS["Amazon SQS Dead-Letter Queue"]
  CW -->|Alarm Notifications| SNS["Amazon SNS Ops Topic"]
```

### AWS Services & Responsibilities
- **Amazon API Gateway (HTTP API v2):** CORS-protected HTTPS proxy to the Express 5 Lambda handler with JSON access logs.
- **AWS Lambda (`BlanketRunApiFunction` & `OperationsStreamFunction`, Node.js 26, arm64):** Stateless API execution via `@codegenie/serverless-express` + idempotent DynamoDB Stream processor with `ReportBatchItemFailures`.
- **Amazon DynamoDB (`PAY_PER_REQUEST`):** 6 tables with GSIs, conditional updates, `TransactWriteItems`, 24h idempotency TTL, and `Operations` stream (`NEW_IMAGE`).
- **Amazon Cognito:** User Pool with 4 RBAC groups (`ADMIN`, `CENTER_MANAGER`, `SHELTER_COORDINATOR`, `VOLUNTEER`) and password policy.
- **Amazon S3 (`DeliveryEvidenceBucket`):** Strictly private bucket (all 4 Public Access Block flags enabled, AES-256 encryption, 90-day lifecycle) accessed exclusively via short-lived pre-signed URLs.
- **Amazon SQS (`StreamDeadLetterQueue`) & Amazon CloudWatch / SNS:** Captures failed stream batches and triggers alarms on Lambda errors, throttles, and DLQ depth.
- **AWS Amplify (`amplify.yml`) & AWS SAM (`infra/template.yaml`):** Frontend hosting and declarative serverless backend IaC.

---

## 3. Local Setup & Docker Commands

### Prerequisites
- Node.js 22+ *(26 recommended; matches Docker & Lambda runtime)* & npm
- Docker Desktop (with Docker Compose v2)

### Quick Start (Docker Compose)
```powershell
docker compose up --build -d
docker compose ps
```
- **Frontend:** http://localhost:5173
- **Backend Health:** http://localhost:3000/api/v1/health
- **DynamoDB Health:** http://localhost:3000/api/v1/health/db

Stop services:
```powershell
docker compose down
```

### Local Development (Outside Docker, using DynamoDB Local container)
1. Start DynamoDB Local:
```powershell
docker compose up -d dynamodb-local
```
2. Initialize tables and seed reproducible demo data (`backend/`):
```powershell
cd backend
npm install
$env:DYNAMODB_ENDPOINT='http://localhost:8000'
$env:AWS_REGION='ap-south-1'
$env:AWS_ACCESS_KEY_ID='local'
$env:AWS_SECRET_ACCESS_KEY='local'
npm run db:init
npm run seed:demo
npm run dev
```
3. Start frontend (`frontend/`):
```powershell
cd frontend
npm install
npm run dev
```

---

## 4. Environment Variables

### Backend (`backend/.env.example`)
| Variable | Default / Example | Description |
|---|---|---|
| `NODE_ENV` | `development` | `development` \| `test` \| `production` (`AUTH_MODE=dev` forbidden in `production`) |
| `PORT` | `3000` | Express server port |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin(s), comma-separated |
| `AUTH_MODE` | `dev` | `dev` (local HMAC JWT) or `cognito` (AWS Cognito JWT + status check) |
| `DEV_AUTH_SECRET` | *(local dev only)* | HMAC secret (>=16 chars) for local dev JWTs |
| `COGNITO_USER_POOL_ID` | *(required in cognito)* | Cognito User Pool ID |
| `COGNITO_CLIENT_ID` | *(required in cognito)* | Cognito App Client ID |
| `AWS_REGION` | `ap-south-1` | AWS Region |
| `DYNAMODB_ENDPOINT` | `http://localhost:8000` | Set only for DynamoDB Local; omit in AWS |
| `TABLE_CENTERS` … `TABLE_OPERATIONS` | `BlanketRun-*` | Logical table names |
| `EVIDENCE_BUCKET_NAME` | *(optional)* | Private S3 bucket for Proof of Delivery; delivery works without it if unset |
| `SNS_TOPIC_ARN` | *(optional)* | Optional SNS topic ARN for ops alerts |

### Frontend (`frontend/.env.example`)
| Variable | Default / Example | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:3000/api/v1` | Backend API base URL |
| `VITE_AUTH_MODE` | `dev` | `dev` or `cognito` |
| `VITE_COGNITO_REGION` | `ap-south-1` | Cognito region |
| `VITE_COGNITO_CLIENT_ID` | *(required in cognito)* | Cognito App Client ID |

---

## 5. Test & Build Commands

### Backend (`backend/`)
```powershell
$env:DYNAMODB_ENDPOINT='http://localhost:8000'
$env:AWS_REGION='ap-south-1'
$env:AWS_ACCESS_KEY_ID='local'
$env:AWS_SECRET_ACCESS_KEY='local'

npm run typecheck      # TypeScript check
npm test               # Full Vitest + Supertest + DynamoDB Local E2E/concurrency/RBAC suite
npm run lint           # ESLint
npm run build          # Compile TS -> dist/
npm run build:lambda   # Bundle lambda.ts + streamHandler.ts via esbuild (node26)
```

### Frontend (`frontend/`)
```powershell
npm run build          # tsc -b && vite build
npm run lint           # ESLint
```

---

## 6. AWS Deployment Steps (SAM + Amplify)

See [docs/deployment-guide.md](docs/deployment-guide.md) and [infra/template.yaml](infra/template.yaml) for full details:
1. Ensure AWS CLI v2 & AWS SAM CLI are installed and configured (`aws sts get-caller-identity`).
2. Build & deploy the serverless stack:
```powershell
cd infra
sam build
sam deploy --guided
```
3. Note the SAM stack outputs (`ApiUrl`, `CognitoUserPoolId`, `CognitoClientId`, `EvidenceBucketName`, `OpsAlertTopicArn`).
4. Create initial Admin user in Cognito User Pool and add to the `ADMIN` group.
5. Configure Amplify environment variables (`VITE_API_BASE_URL`, `VITE_AUTH_MODE=cognito`, `VITE_COGNITO_REGION`, `VITE_COGNITO_CLIENT_ID`) and deploy `frontend/` via `amplify.yml`.
6. Update SAM `AllowedOrigin` parameter to match the Amplify HTTPS URL so API Gateway CORS and S3 CORS allow browser requests.

---

## 7. API Overview & Role Matrix

### Key Endpoints (`/api/v1`)
- **Health:** `GET /health`, `GET /health/db`
- **Auth:** `POST /auth/dev-login` (dev only), `GET /auth/me`, `GET/POST /auth/users`, `PUT /auth/users/:username/role`
- **Centers & Inventory:** `GET/POST /centers`, `GET /centers/:centerId`, `PATCH /centers/:centerId/managers`, `GET /centers/:centerId/inventory`, `POST /centers/:centerId/inventory/receive`, `POST /centers/:centerId/inventory/write-off`
- **Shelters & Demand:** `GET/POST /shelters`, `GET /shelters/:shelterId`, `PATCH /shelters/:shelterId/coordinators`, `GET /shelters/:shelterId/demands`, `PUT /shelters/:shelterId/demands/:itemType`, `GET /shelters/over-allocations/all`, `GET /shelters/:shelterId/over-allocations`
- **Allocations & Reallocations:** `GET /allocations/suggestions`, `POST /allocations/confirm`, `GET /allocations/reallocation-recommendations`, `POST /allocations/reallocate`
- **Pickups & Proof of Delivery:** `GET /pickups/open`, `GET /pickups/my-assignments`, `GET /pickups/center/:centerId`, `GET /pickups/:pickupId`, `POST /pickups/:pickupId/claim`, `POST /pickups/:pickupId/collect`, `POST /pickups/:pickupId/deliver`, `POST /pickups/:pickupId/confirm-receipt`, `POST /pickups/:pickupId/cancel`, `POST /pickups/:pickupId/reassign`, `GET /pickups/evidence/status`, `POST /pickups/:pickupId/evidence/upload-url`, `POST /pickups/:pickupId/evidence`, `GET /pickups/:pickupId/evidence/view-url`
- **Operations:** `GET /operations/audits`, `GET /operations/analytics`, `GET /operations/notifications`, `POST /operations/notifications/read`

### Role & Permission Matrix
| Capability | `ADMIN` | `CENTER_MANAGER` | `SHELTER_COORDINATOR` | `VOLUNTEER` |
|---|:---:|:---:|:---:|:---:|
| Create centers / shelters & assign owners | Yes | — | — | — |
| Manage Cognito users & roles | Yes | — | — | — |
| View center inventory / receive / write-off | Yes | Assigned only | — | — |
| View shelter demand / upsert demand | Yes | — | Assigned only | — |
| Confirm allocations & approve reallocations | Yes | — | — | — |
| Cancel / reassign uncollected pickups | Yes | — | — | — |
| View open pickups / claim / collect / deliver | View | — | — | Yes (own claimed) |
| Upload delivery proof (S3 pre-signed) | Yes | — | — | Owning volunteer (`COLLECTED`) |
| View delivery proof (S3 pre-signed) | Yes | Assigned only | Assigned only | Own claimed |
| Confirm shelter delivery receipt | Yes | — | Assigned only | — |
| View analytics & audit logs | Yes | — | — | — |
| View & mark own/role notifications read | Yes | Yes | Yes | Yes |

---

## 8. Database Design, Business Rules & Security Decisions

- **6 DynamoDB Tables:** `Centers` (`RegionIndex`), `Shelters` (`RegionIndex`), `Inventory` (`ItemTypeIndex`), `ShelterDemand` (`StatusIndex`), `PickupTasks` (`OpenPickupsByRegionIndex`, `VolunteerAssignmentsIndex`, `ShelterHistoryIndex`, `CenterPickupsIndex`), `Operations` (`RecordTypeTimelineIndex`, TTL `expiresAt`, Stream `NEW_IMAGE`).
- **Inventory Accounting Invariant:** `totalReceived === availableQty + reservedQty + inTransitQty + distributedQty + writtenOffQty`, all strictly non-negative integers.
- **Collected-Stock Protection:** Pickups in `COLLECTED` or `DELIVERED` status cannot be cancelled or reallocated when shelter demand drops (`OVER_ALLOCATED` alerts surface instead).
- **Security Hardening:**
  - Server-side RBAC + resource-scoping (`managerIds`, `coordinatorIds`, `volunteerId`) on all reads & mutations; `VOLUNTEER` list responses omit `managerIds`/`coordinatorIds`.
  - Demand status distinguishes `ALLOCATED` (committed, awaiting delivery) from `FULFILLED` (delivered), and `confirm-receipt` rejects duplicate confirmations (`409`).
  - S3 evidence uploads require `HeadObject` verification, strict UUID object keys, TLS-only bucket policy, and `attachment` disposition for PDFs.
  - `AUTH_MODE=dev` is strictly rejected by Zod when `NODE_ENV=production`.
  - Cognito verifier checks signature, issuer, `token_use='id'`, expiration, client ID, role group, and disabled status (`Enabled`).
  - Sliding-window rate limiting on auth & API routes (paired with API Gateway stage throttling), Helmet security headers, 100KB JSON body cap, `400` on malformed JSON, redacted public `/health/db`, and structured request-ID logging without secrets/PII.
  - Idempotency keys (`IDEM#<actorId>#<key>`) stored atomically in `TransactWriteItems` with canonical request hashing and concurrent-retry replay resolution.

### Known Limitations
- In local Docker mode without AWS S3, Proof of Delivery S3 uploads report `S3 disabled in local mode` and do not block delivery completion; S3 upload/view URLs require deploying the SAM stack or configuring `EVIDENCE_BUCKET_NAME`.
- Rate limiting uses per-process sliding windows paired with API Gateway `$default` stage throttling (`100` burst / `50` req/s).
- New AWS accounts in `ap-south-1` default to a Lambda `ConcurrentExecutions` quota of `10`, so an unthrottled 50-request simultaneous claim burst can return `503` throttles alongside `409` conflicts until a Service Quota increase is approved (zero double-claims occur).

---

## 9. Judge Demonstration Sequence (5-Minute Walkthrough)

> **Live site vs. local Docker:** On the live Amplify URL (`AUTH_MODE=cognito`), sign in using the dedicated Cognito judge accounts shared in the submission form. In local Docker (`AUTH_MODE=dev`), use the one-click quick-login buttons (`admin-1`, `mgr-1`, `coord-1`, `vol-1`).

Prepare local environment cleanly:
```powershell
docker compose up -d dynamodb-local
cd backend
$env:DYNAMODB_ENDPOINT='http://localhost:8000'; $env:AWS_REGION='ap-south-1'; $env:AWS_ACCESS_KEY_ID='local'; $env:AWS_SECRET_ACCESS_KEY='local'
npm run db:init; npm run seed:demo
```
*(Or start full stack with `docker compose up --build -d` and run `npm run seed:demo` against `localhost:8000`.)*

1. **Admin Setup & Overview (`/login` → `admin-1`):** Show live KPIs, Centers/Shelters, and create a new Center or Shelter (or inspect seeded `Central Relief Hub` & `North Night Shelter`).
2. **Center Manager (`mgr-1`):** Record incoming donation (`+40 BLANKETS`) and show the balanced Inventory Ledger invariant (`totalReceived = available + reserved + inTransit + distributed + writtenOff`).
3. **Shelter Coordinator (`coord-1`):** Submit/update demand (`60 BLANKETS`) for a shelter.
4. **Admin Allocation (`admin-1`):** View explainable Haversine **Allocation Suggestions** (note inventory is still unreserved) → click **Confirm & Reserve** → stock moves to `reservedQty` and an `OPEN` pickup is created.
5. **Volunteer Discovery (`vol-1`):** View the **Interactive Pickup Map**, click **Use My Location** (or test denying permission gracefully), sort by Urgency/Distance, and **Claim** the pickup (protected by DynamoDB conditional `TransactWriteItems`).
6. **Collection & Delivery (`vol-1` → `coord-1`):** Volunteer confirms **Collection** (`reservedQty` → `inTransitQty`) and **Delivery** (`inTransitQty` → `distributedQty`); Coordinator views incoming delivery and clicks **Confirm Receipt**.
7. **Intelligent Reallocation (`coord-1` → `admin-1`):** Coordinator lowers demand below allocated qty → `OVER_ALLOCATED` alert + Admin notification appears → Admin opens **Intelligent Reallocation Recommendations** and clicks **Approve & Reallocate** to atomically move/split excess `OPEN` stock to an unmet shelter.
8. **Analytics, Notifications & Audit Log (`admin-1`):** Show the **Alerts** bell (unread badge + mark read), **Operations Analytics & Fulfillment** charts/filters, and **Immutable Operations Audit Log**.
9. **Concurrency & Idempotency Proof (Terminal):** Run `npm test` in `backend/` to execute all 14 automated test files, including the **50-volunteer simultaneous claim race** (1 wins, 49 get `409 Conflict`), dual-admin stock allocation race, and concurrent idempotency retry replay.

---

## 10. Documentation

- [start.md](start.md) — Quick start for Docker Compose
- [docs/deployment-guide.md](docs/deployment-guide.md) — AWS SAM + Amplify deployment runbook
- [docs/architecture.md](docs/architecture.md) · [docs/database-schema.md](docs/database-schema.md) · [docs/api-contract.md](docs/api-contract.md) · [docs/testing-strategy.md](docs/testing-strategy.md)
