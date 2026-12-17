# Blanket Run — API Contract (`/api/v1`)

All endpoints (except `/health`, `/health/db`, and `/auth/dev-login`) require:
- `Authorization: Bearer <token>`
- Optional `Idempotency-Key: <unique-key>` on mutation endpoints (`POST` / `PUT`) for safe retry replay.

User identity and role are **always** extracted from the verified token on the backend—never from request bodies.

---

## 1. Health
- `GET /api/v1/health` — Returns `{ status, service, timestamp }`.
- `GET /api/v1/health/db` — Verifies DynamoDB connectivity and returns table list.

## 2. Authentication (Dev Mode & Amazon Cognito)
- `POST /api/v1/auth/dev-login` *(disabled when `NODE_ENV=production` or `AUTH_MODE=cognito`)*
  - Body: `{ userId, role: "ADMIN" | "CENTER_MANAGER" | "SHELTER_COORDINATOR" | "VOLUNTEER", email?, name? }`
  - Response `200`: `{ token, tokenType: "Bearer", user }`
- `GET /api/v1/auth/me` *(authenticated)* — Returns `{ user }`.
- `GET /api/v1/auth/users` *(`ADMIN`, `AUTH_MODE=cognito`)* — Lists Cognito users (`sub`, `email`, `groups`).
- `POST /api/v1/auth/users` *(`ADMIN`, `AUTH_MODE=cognito`)* — Body: `{ email, password, role, name? }` -> creates Cognito user with permanent password and role group (`201 { user }`).
- `PUT /api/v1/auth/users/:username/role` *(`ADMIN`, `AUTH_MODE=cognito`)* — Body: `{ role }` -> updates Cognito group membership.

## 3. Collection Centers & Inventory
- `GET /api/v1/centers?region=default` *(authenticated)* — Lists centers in region.
- `POST /api/v1/centers` *(`ADMIN`)* — Body: `{ name, address, region?, latitude, longitude, managerIds? }` -> `201 { center }`.
- `GET /api/v1/centers/:centerId` *(authenticated)* — Returns `200 { center, inventory }`.
- `PATCH /api/v1/centers/:centerId/managers` *(`ADMIN`)* — Body: `{ managerIds }` -> `200 { center }`.
- `GET /api/v1/centers/:centerId/inventory` *(authenticated)* — Returns `200 { inventory }`.
- `POST /api/v1/centers/:centerId/inventory/receive` *(`ADMIN` or assigned `CENTER_MANAGER`)*
  - Body: `{ itemType: "BLANKETS" | "JACKETS" | "SWEATERS", quantity, note? }` -> `200 { inventory }`.
- `POST /api/v1/centers/:centerId/inventory/write-off` *(`ADMIN` or assigned `CENTER_MANAGER`)*
  - Body: `{ itemType, quantity, note? }` -> `200 { inventory }` (`409` if `availableQty < quantity`).

## 4. Shelters & Dynamic Demand
- `GET /api/v1/shelters?region=default` *(authenticated)* — Lists shelters in region.
- `POST /api/v1/shelters` *(`ADMIN`)* — Body: `{ name, address, region?, latitude, longitude, priority?, coordinatorIds? }` -> `201 { shelter }`.
- `GET /api/v1/shelters/:shelterId` *(authenticated)* — Returns `200 { shelter, demands, pickups }`.
- `PATCH /api/v1/shelters/:shelterId/coordinators` *(`ADMIN`)* — Body: `{ coordinatorIds }` -> `200 { shelter }`.
- `GET /api/v1/shelters/:shelterId/demands` *(authenticated)* — Returns `200 { demands }`.
- `PUT /api/v1/shelters/:shelterId/demands/:itemType` *(`ADMIN` or assigned `SHELTER_COORDINATOR`)*
  - Body: `{ requestedQty }` -> `200 { demand, affectedPickups: { uncollected, collectedOrDelivered } }`.
- `GET /api/v1/shelters/:shelterId/over-allocations` *(`ADMIN` or assigned `SHELTER_COORDINATOR`)*
  - Returns `200 { overAllocatedDemands, affectedPickups }`.
- `GET /api/v1/shelters/over-allocations/all?region=default` *(`ADMIN`)* — Returns `200 { overAllocatedDemands }` (filtered by `region` when provided).

## 5. Supply-Demand Allocation Engine
- `GET /api/v1/allocations/suggestions?region=default&itemType=BLANKETS` *(`ADMIN`)*
  - Read-only explainable Haversine suggestions (`200 { suggestions }`). Never reserves inventory.
- `POST /api/v1/allocations/confirm` *(`ADMIN`)*
  - Body: `{ centerId, shelterId, itemType, quantity }`
  - Atomically reserves stock, allocates demand, creates `OPEN` pickup -> `201 { pickup }`.

## 6. Pickups & Lifecycle
- `GET /api/v1/pickups/open?region=default&itemType=BLANKETS&lat=...&lng=...&maxDistanceKm=...` *(authenticated)*
- `GET /api/v1/pickups/my-assignments` *(`VOLUNTEER` or `ADMIN`)*
- `GET /api/v1/pickups/center/:centerId` *(`ADMIN` or assigned `CENTER_MANAGER`)*
- `GET /api/v1/pickups/:pickupId` *(authenticated)*
- `POST /api/v1/pickups/:pickupId/claim` *(`VOLUNTEER`)* — `OPEN -> CLAIMED` (`409` on concurrent claim).
- `POST /api/v1/pickups/:pickupId/collect` *(assigned `VOLUNTEER`)* — `CLAIMED -> COLLECTED` (`reservedQty -> inTransitQty`).
- `POST /api/v1/pickups/:pickupId/deliver` *(assigned `VOLUNTEER`)* — `COLLECTED -> DELIVERED` (`inTransitQty -> distributedQty`, `allocatedQty -> fulfilledQty`).
- `POST /api/v1/pickups/:pickupId/cancel` *(`ADMIN`)* — Body: `{ reason? }`; `OPEN|CLAIMED -> CANCELLED` (`409` if already `COLLECTED`/`DELIVERED`).
- `POST /api/v1/pickups/:pickupId/reassign` *(`ADMIN`)* — Body: `{ targetShelterId }`; atomically moves uncollected pickup to new shelter.

## 7. Operations Audit
- `GET /api/v1/operations/audits?limit=50` *(`ADMIN`)* — Returns recent audit events.
