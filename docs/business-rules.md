# Blanket Run — Business Rules & Invariants

## 1. Inventory Accounting Invariant
Every `Inventory` item `(centerId, itemType)` must always satisfy:

```text
totalReceived = availableQty + reservedQty + inTransitQty + distributedQty + writtenOffQty
```

- All six counters must be non-negative integers (`>= 0`).
- Receiving donations increases `totalReceived` and `availableQty` equally.
- Writing off damaged/expired stock moves units from `availableQty` to `writtenOffQty` (guarded by `availableQty >= qty`).
- Confirming an allocation moves units from `availableQty` to `reservedQty`.
- Confirming physical collection moves units from `reservedQty` to `inTransitQty`.
- Confirming delivery moves units from `inTransitQty` to `distributedQty`.
- Cancelling an eligible uncollected pickup (`OPEN` or permitted `CLAIMED`) moves units from `reservedQty` back to `availableQty`.

## 2. Supply-Demand Allocation Engine
1. Suggestions are **read-only** and never reserve inventory automatically.
2. Eligibility: `ShelterDemand` with `remainingDemand > 0` matched against `Inventory` with `availableQty > 0` for the same `itemType`.
3. Distance is computed deterministically via the **Haversine** formula using `(center.latitude, center.longitude)` and `(shelter.latitude, shelter.longitude)`.
4. Ranking prioritizes higher-urgency shelters (`priority` ascending, `1` = highest) and shorter Haversine distance.
5. Inventory is reserved **only** when an `ADMIN` explicitly confirms an allocation via `TransactWriteItems`.

## 3. Pickup Lifecycle State Machine
Allowed transitions:
- `OPEN -> CLAIMED` (Volunteer claim; fails with `409 Conflict` if already claimed)
- `CLAIMED -> COLLECTED` (Assigned volunteer only; moves `reservedQty -> inTransitQty`)
- `COLLECTED -> DELIVERED` (Assigned volunteer only; moves `inTransitQty -> distributedQty`, `allocatedQty -> fulfilledQty`)
- `OPEN -> CANCELLED` (Admin/authorized release; returns `reservedQty -> availableQty`)
- `CLAIMED -> CANCELLED` (Admin exception release only before physical collection; returns `reservedQty -> availableQty`)

`COLLECTED` (in-transit) and `DELIVERED` pickups are **never** silently cancelled or released.

## 4. Dynamic Shelter Demand & Over-Allocation
When a `SHELTER_COORDINATOR` lowers `requestedQty`:
- Remaining demand is recalculated: `max(0, requestedQty - (allocatedQty + fulfilledQty))`.
- If `allocatedQty + fulfilledQty > requestedQty`, demand status becomes `OVER_ALLOCATED`.
- Affected pickups are grouped into uncollected (`OPEN`, `CLAIMED`) vs. already collected/delivered (`COLLECTED`, `DELIVERED`).
- Admins may cancel eligible uncollected pickups or reassign them atomically to another shelter with unmet demand for the same `itemType`.
- `COLLECTED` and `DELIVERED` bundles remain preserved in inventory and audit history.
