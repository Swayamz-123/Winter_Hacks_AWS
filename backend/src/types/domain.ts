export const USER_ROLES = [
  'ADMIN',
  'CENTER_MANAGER',
  'SHELTER_COORDINATOR',
  'VOLUNTEER',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const ITEM_TYPES = ['BLANKETS', 'JACKETS', 'SWEATERS'] as const;

export type ItemType = (typeof ITEM_TYPES)[number];

export const PICKUP_STATUSES = [
  'OPEN',
  'CLAIMED',
  'COLLECTED',
  'DELIVERED',
  'CANCELLED',
] as const;

export type PickupStatus = (typeof PICKUP_STATUSES)[number];

export const DEMAND_STATUSES = [
  'UNMET',
  'PARTIAL',
  'ALLOCATED',
  'FULFILLED',
  'OVER_ALLOCATED',
] as const;

export type DemandStatus = (typeof DEMAND_STATUSES)[number];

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

export interface ShelterDemandRecord {
  shelterId: string;
  itemType: ItemType;
  requestedQty: number;
  allocatedQty: number;
  fulfilledQty: number;
  priority: number;
  status: DemandStatus;
  updatedAt: string;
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
}

export type OperationRecordType = 'AUDIT' | 'IDEMPOTENCY' | 'TX_REF';

export interface OperationRecord {
  pk: string;
  sk: string;
  recordType: OperationRecordType;
  entityType?: string;
  entityId?: string;
  action?: string;
  actorId?: string;
  actorRole?: UserRole | 'SYSTEM';
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  idempotencyKey?: string;
  requestHash?: string;
  responseStatus?: number;
  responseBody?: string;
  expiresAt?: number;
  createdAt: string;
}
