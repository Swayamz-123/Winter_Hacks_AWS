import { apiFetch, generateIdempotencyKey } from '../../services/apiClient';
import type {
  DemandRecord,
  ItemType,
  PickupTask,
  Shelter,
} from '../../types/domain';

export interface CreateShelterPayload {
  name: string;
  address: string;
  region: string;
  latitude: number;
  longitude: number;
  priority: number;
  coordinatorIds: string[];
}

export interface AffectedPickups {
  uncollected: PickupTask[];
  collectedOrDelivered: PickupTask[];
}

export function listShelters(region = 'default'): Promise<{ shelters: Shelter[] }> {
  const safeRegion = region.trim() || 'default';
  return apiFetch<{ shelters: Shelter[] }>(`/shelters?region=${encodeURIComponent(safeRegion)}`);
}

export function getShelterDetails(shelterId: string): Promise<{
  shelter: Shelter;
  demands: DemandRecord[];
  pickups: PickupTask[];
}> {
  return apiFetch<{
    shelter: Shelter;
    demands: DemandRecord[];
    pickups: PickupTask[];
  }>(`/shelters/${shelterId}`);
}

export function createShelter(payload: CreateShelterPayload): Promise<{ shelter: Shelter }> {
  return apiFetch<{ shelter: Shelter }>('/shelters', {
    method: 'POST',
    body: JSON.stringify(payload),
    idempotencyKey: generateIdempotencyKey('shelter-create'),
  });
}

export function upsertShelterDemand(
  shelterId: string,
  itemType: ItemType,
  requestedQty: number,
): Promise<{ demand: DemandRecord; affectedPickups: AffectedPickups }> {
  return apiFetch<{ demand: DemandRecord; affectedPickups: AffectedPickups }>(
    `/shelters/${shelterId}/demands/${itemType}`,
    {
      method: 'PUT',
      body: JSON.stringify({ requestedQty }),
      idempotencyKey: generateIdempotencyKey('demand'),
    },
  );
}

export function getShelterOverAllocations(shelterId: string): Promise<{
  overAllocatedDemands: DemandRecord[];
  affectedPickups: AffectedPickups;
}> {
  return apiFetch<{
    overAllocatedDemands: DemandRecord[];
    affectedPickups: AffectedPickups;
  }>(`/shelters/${shelterId}/over-allocations`);
}

export function listAllOverAllocations(region = 'default'): Promise<{
  overAllocatedDemands: DemandRecord[];
}> {
  const safeRegion = region.trim() || 'default';
  return apiFetch<{ overAllocatedDemands: DemandRecord[] }>(
    `/shelters/over-allocations/all?region=${encodeURIComponent(safeRegion)}`,
  );
}
