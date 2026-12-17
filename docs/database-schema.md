# Blanket Run — DynamoDB Data Model & Access Patterns

Blanket Run uses a **multi-table Amazon DynamoDB** design so each domain boundary is clear, transactional rules stay readable, and teammates can work in parallel without single-table key collisions.

Every normal application query uses **`Query`** (never `Scan`) via primary keys or Global Secondary Indexes (GSIs).

---

## 1. Tables & Keys

### 1.1 `Centers` (`TABLE_CENTERS`)
Stores collection center metadata and assigned managers.
- **Primary Key**: `centerId` (`S`)
- **Attributes**:
  - `centerId` (`S`): UUID
  - `name` (`S`)
  - `address` (`S`)
  - `region` (`S`): Region/zone identifier (e.g. `default`, `north-zone`)
  - `latitude` (`N`), `longitude` (`N`)
  - `managerIds` (`L<S>`): Cognito `sub` / user IDs allowed to manage this center
  - `isActive` (`BOOL`)
  - `createdAt` (`S`), `updatedAt` (`S`)
- **GSI — `RegionIndex`**:
  - PK: `region` (`S`), SK: `centerId` (`S`), Projection: `ALL`

### 1.2 `Shelters` (`TABLE_SHELTERS`)
Stores shelter metadata, priority, and assigned coordinators.
- **Primary Key**: `shelterId` (`S`)
- **Attributes**:
  - `shelterId` (`S`): UUID
  - `name` (`S`)
  - `address` (`S`)
  - `region` (`S`)
  - `latitude` (`N`), `longitude` (`N`)
  - `priority` (`N`): Urgency score (`1` = highest urgency .. `5` = standard)
  - `coordinatorIds` (`L<S>`)
  - `isActive` (`BOOL`)
  - `createdAt` (`S`), `updatedAt` (`S`)
- **GSI — `RegionIndex`**:
  - PK: `region` (`S`), SK: `shelterId` (`S`), Projection: `ALL`

### 1.3 `Inventory` (`TABLE_INVENTORY`)
Independent per-center inventory counters per item category (`BLANKETS`, `JACKETS`, `SWEATERS`).
- **Partition Key**: `centerId` (`S`)
- **Sort Key**: `itemType` (`S`)
- **Attributes**:
  - `totalReceived` (`N`)
  - `availableQty` (`N`)
  - `reservedQty` (`N`)
  - `inTransitQty` (`N`)
  - `distributedQty` (`N`)
  - `writtenOffQty` (`N`)
  - `version` (`N`): Optimistic concurrency / audit counter
  - `updatedAt` (`S`)
- **Mandatory Invariant**:
  `totalReceived === availableQty + reservedQty + inTransitQty + distributedQty + writtenOffQty` (all fields `>= 0`).
- **GSI — `ItemTypeIndex`**:
  - PK: `itemType` (`S`), SK: `centerId` (`S`), Projection: `ALL`

### 1.4 `ShelterDemand` (`TABLE_SHELTER_DEMAND`)
Tracks requested, allocated, and fulfilled quantities per shelter and item category.
- **Partition Key**: `shelterId` (`S`)
- **Sort Key**: `itemType` (`S`)
- **Attributes**:
  - `requestedQty` (`N`)
  - `allocatedQty` (`N`): Currently committed in `OPEN`, `CLAIMED`, or `COLLECTED` pickups
  - `fulfilledQty` (`N`): Already `DELIVERED`
  - `priority` (`N`): Mirrored from `Shelters` for deterministic allocation sorting
  - `status` (`S`): `UNMET` | `PARTIAL` | `FULFILLED` | `OVER_ALLOCATED`
  - `updatedAt` (`S`)
- **GSI — `StatusIndex`**:
  - PK: `status` (`S`), SK: `shelterId` (`S`), Projection: `ALL`

### 1.5 `PickupTasks` (`TABLE_PICKUP_TASKS`)
Tracks allocated pickup bundles through `OPEN -> CLAIMED -> COLLECTED -> DELIVERED` (or `CANCELLED`).
- **Partition Key**: `pickupId` (`S`)
- **Attributes**:
  - `pickupId` (`S`)
  - `region` (`S`)
  - `centerId` (`S`)
  - `shelterId` (`S`)
  - `itemType` (`S`)
  - `quantity` (`N`)
  - `status` (`S`): `OPEN` | `CLAIMED` | `COLLECTED` | `DELIVERED` | `CANCELLED`
  - `statusCreatedAt` (`S`): Composite GSI sort key `${status}#${createdAt}#${pickupId}`
  - `volunteerId` (`S`, optional — omitted when `OPEN` so `VolunteerAssignmentsIndex` stays sparse)
  - `distanceKm` (`N`)
  - `version` (`N`)
  - `createdAt` (`S`), `claimedAt` (`S?`), `collectedAt` (`S?`), `deliveredAt` (`S?`), `cancelledAt` (`S?`), `updatedAt` (`S`)
- **GSIs**:
  1. **`OpenPickupsByRegionIndex`**: PK `region` (`S`), SK `statusCreatedAt` (`S`) — query `region = :r AND begins_with(statusCreatedAt, 'OPEN#')` for OPEN pickup listings.
  2. **`VolunteerAssignmentsIndex`** (sparse): PK `volunteerId` (`S`), SK `updatedAt` (`S`) — lists tasks claimed/collected/delivered by a volunteer.
  3. **`ShelterHistoryIndex`**: PK `shelterId` (`S`), SK `createdAt` (`S`) — lists incoming allocations, over-allocation affected bundles, and delivery history for a shelter.
  4. **`CenterPickupsIndex`**: PK `centerId` (`S`), SK `createdAt` (`S`) — lists outgoing pickups for a collection center manager.

### 1.6 `Operations` (`TABLE_OPERATIONS`)
Stores immutable audit events, API idempotency records, and transaction references.
- **Partition Key**: `pk` (`S`)
  - Audit: `AUDIT#${entityType}#${entityId}`
  - Idempotency: `IDEM#${actorId}#${idempotencyKey}`
- **Sort Key**: `sk` (`S`)
  - Audit: `${createdAt}#${eventId}`
  - Idempotency: `META`
- **Attributes**:
  - `recordType` (`S`): `AUDIT` | `IDEMPOTENCY` | `TX_REF`
  - `entityType` (`S?`), `entityId` (`S?`), `action` (`S?`), `actorId` (`S?`), `actorRole` (`S?`)
  - `beforeState` (`M?`), `afterState` (`M?`), `metadata` (`M?`)
  - `idempotencyKey` (`S?`), `requestHash` (`S?`), `responseStatus` (`N?`), `responseBody` (`S?`)
  - `expiresAt` (`N?`): Unix epoch seconds for DynamoDB **TTL** (enabled on `expiresAt`, used on `IDEMPOTENCY` records)
  - `createdAt` (`S`)
- **GSI — `RecordTypeTimelineIndex`**:
  - PK: `recordType` (`S`), SK: `createdAt` (`S`) — chronological queries for recent `AUDIT` events on the Admin dashboard.

---

## 2. Access Pattern Matrix

| Access Pattern | Table / Index | DynamoDB Operation | Key Condition |
| :--- | :--- | :--- | :--- |
| Get center by ID | `Centers` | `GetItem` | `centerId = :id` |
| List centers in region | `Centers.RegionIndex` | `Query` | `region = :region` |
| Get shelter by ID | `Shelters` | `GetItem` | `shelterId = :id` |
| List shelters in region | `Shelters.RegionIndex` | `Query` | `region = :region` |
| Get center inventory for item | `Inventory` | `GetItem` | `centerId = :c, itemType = :t` |
| List all items at a center | `Inventory` | `Query` | `centerId = :c` |
| Find centers stocking an item | `Inventory.ItemTypeIndex` | `Query` | `itemType = :t` |
| Get shelter demand for item | `ShelterDemand` | `GetItem` | `shelterId = :s, itemType = :t` |
| List all demands for a shelter | `ShelterDemand` | `Query` | `shelterId = :s` |
| List unmet / over-allocated demands | `ShelterDemand.StatusIndex` | `Query` | `status = :status` |
| Get pickup task by ID | `PickupTasks` | `GetItem` | `pickupId = :p` |
| List OPEN pickups in region | `PickupTasks.OpenPickupsByRegionIndex` | `Query` | `region = :r AND begins_with(statusCreatedAt, 'OPEN#')` |
| List volunteer's assignments | `PickupTasks.VolunteerAssignmentsIndex` | `Query` | `volunteerId = :v` |
| List shelter's pickups & history | `PickupTasks.ShelterHistoryIndex` | `Query` | `shelterId = :s` |
| List center's outgoing pickups | `PickupTasks.CenterPickupsIndex` | `Query` | `centerId = :c` |
| Get idempotency record | `Operations` | `GetItem` | `pk = 'IDEM#...', sk = 'META'` |
| List audit events for entity | `Operations` | `Query` | `pk = 'AUDIT#...'` |
| List recent global audit events | `Operations.RecordTypeTimelineIndex` | `Query` | `recordType = 'AUDIT'` (`ScanIndexForward: false`) |
