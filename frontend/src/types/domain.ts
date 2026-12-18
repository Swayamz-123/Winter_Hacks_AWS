export const USER_ROLES = [
  'ADMIN',
  'CENTER_MANAGER',
  'SHELTER_COORDINATOR',
  'VOLUNTEER',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const ITEM_TYPES = ['BLANKETS', 'JACKETS', 'SWEATERS'] as const;

export type ItemType = (typeof ITEM_TYPES)[number];

export type PickupStatus =
  | 'OPEN'
  | 'CLAIMED'
  | 'COLLECTED'
  | 'DELIVERED'
  | 'CANCELLED';

export type DemandStatus =
  | 'UNMET'
  | 'PARTIAL'
  | 'FULFILLED'
  | 'OVER_ALLOCATED';

export interface AuthUser {
  userId: string;
  role: UserRole;
  email?: string;
  name?: string;
}

export interface Center {
  centerId: string;
  name: string;
  address: string;
  region: string;
  latitude: number;
  longitude: number;
  managerIds: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Shelter {
  shelterId: string;
  name: string;
  address: string;
  region: string;
  latitude: number;
  longitude: number;
  priority: number;
  coordinatorIds: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryRecord {
  centerId: string;
  itemType: ItemType;
  totalReceived: number;
  availableQty: number;
  reservedQty: number;
  inTransitQty: number;
  distributedQty: number;
  writtenOffQty: number;
  version: number;
  updatedAt: string;
}

export interface DemandRecord {
  shelterId: string;
  itemType: ItemType;
  requestedQty: number;
  allocatedQty: number;
  fulfilledQty: number;
  priority: number;
  status: DemandStatus;
  updatedAt: string;
  remainingDemand: number;
  overAllocatedQty: number;
}

export interface DeliveryEvidence {
  objectKey: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string;
  uploadedAt: string;
  note?: string;
}

export interface PickupTask {
  pickupId: string;
  region: string;
  centerId: string;
  shelterId: string;
  itemType: ItemType;
  quantity: number;
  status: PickupStatus;
  statusCreatedAt: string;
  volunteerId?: string;
  distanceKm: number;
  version: number;
  evidence?: DeliveryEvidence;
  deliveryConfirmedBy?: string;
  deliveryConfirmedAt?: string;
  createdAt: string;
  claimedAt?: string;
  collectedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  updatedAt: string;
  center?: Pick<Center, 'centerId' | 'name' | 'address' | 'latitude' | 'longitude'>;
  shelter?: Pick<
    Shelter,
    'shelterId' | 'name' | 'address' | 'latitude' | 'longitude' | 'priority'
  >;
  volunteerDistanceKm?: number;
  centerAvailableQty?: number;
}

export interface AllocationSuggestion {
  centerId: string;
  centerName: string;
  shelterId: string;
  shelterName: string;
  shelterPriority: number;
  region: string;
  itemType: ItemType;
  suggestedQty: number;
  distanceKm: number;
  remainingDemandBefore: number;
  remainingDemandAfter: number;
  reason: string;
}

export interface ReallocationRecommendation {
  recommendationKey: string;
  pickupId: string;
  pickupStatus: 'OPEN' | 'CLAIMED';
  mode: 'FULL_REASSIGN' | 'SPLIT_OPEN_PICKUP';
  centerId: string;
  centerName: string;
  sourceShelterId: string;
  sourceShelterName: string;
  targetShelterId: string;
  targetShelterName: string;
  targetShelterPriority: number;
  region: string;
  itemType: ItemType;
  suggestedQty: number;
  sourceExcessQty: number;
  targetRemainingDemand: number;
  distanceKm: number;
  impactScore: number;
  feasibility: 'HIGH' | 'MEDIUM';
  reason: string;
}

export interface AuditEvent {
  pk: string;
  sk: string;
  recordType: 'AUDIT' | 'IDEMPOTENCY' | 'TX_REF';
  entityType?: string;
  entityId?: string;
  action?: string;
  actorId?: string;
  actorRole?: string;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  createdAt: string;
}
