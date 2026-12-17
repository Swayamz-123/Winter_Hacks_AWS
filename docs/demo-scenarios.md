# Blanket Run — Live Demo Scenarios

Use these three end-to-end scenarios during judging to demonstrate the hard engineering problems solved by Blanket Run.

---

## Scenario 1: Inventory Accounting & Explainable Haversine Allocation
1. **Admin (`admin-1`)** registers `Central Hub` (`28.6139, 77.2090`), `North Shelter` (`28.6350, 77.2250`, Priority `1`), and `South Shelter` (`28.5900, 77.2100`, Priority `2`).
2. **Center Manager (`mgr-1`)** records `+100 BLANKETS` and writes off `10` damaged units (`totalReceived=100`, `available=90`, `writtenOff=10` — invariant stays balanced).
3. **Shelter Coordinator (`coord-1`)** sets `North Shelter` demand to `60` and `South Shelter` demand to `50`.
4. **Admin** views **Haversine Allocation Suggestions**: Priority `1` (`North Shelter`) is matched first with explainable distance and available stock, and **nothing is reserved** until **Confirm & Reserve** is clicked.

## Scenario 2: Concurrency-Safe Volunteer Claim & Full Lifecycle
1. Confirm an allocation creating an `OPEN` pickup (`25 BLANKETS`).
2. Demonstrate (via UI or `phase2.e2e.test.ts` 50-request race) that simultaneous claims on the same pickup allow **only 1 volunteer** to succeed (`200`) while competing requests receive **`409 Conflict`** from DynamoDB conditional `TransactWriteItems`.
3. Volunteer confirms **Collection** (`reservedQty -> inTransitQty`, `CLAIMED -> COLLECTED`) and **Delivery** (`inTransitQty -> distributedQty`, `allocatedQty -> fulfilledQty`, `COLLECTED -> DELIVERED`).

## Scenario 3: Dynamic Mid-Route Demand Change & Reassignment
1. Confirm two `OPEN` pickups (`15` and `10` blankets) for `North Shelter`.
2. **Shelter Coordinator** lowers `North Shelter`'s `requestedQty` below committed stock -> system flags **`OVER_ALLOCATED`** and separates `uncollected` (`OPEN`/`CLAIMED`) from `collectedOrDelivered` (`COLLECTED`/`DELIVERED`).
3. **Admin** demonstrates that `COLLECTED` pickups **cannot** be silently cancelled (`409`), then **Reassigns** the `15`-blanket uncollected pickup to `South Shelter` and **Cancels** the `10`-blanket pickup to release `reservedQty` back to `availableQty`.
