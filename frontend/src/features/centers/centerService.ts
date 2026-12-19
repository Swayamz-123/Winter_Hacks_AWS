import { apiFetch, generateIdempotencyKey } from '../../services/apiClient';
import type { Center, InventoryRecord } from '../../types/domain';

export interface CreateCenterPayload {
  name: string;
  address: string;
  region: string;
  latitude: number;
  longitude: number;
  managerIds: string[];
}

export function listCenters(region = 'default'): Promise<{ centers: Center[] }> {
  const safeRegion = region.trim() || 'default';
  return apiFetch<{ centers: Center[] }>(`/centers?region=${encodeURIComponent(safeRegion)}`);
}

export function getCenterDetails(
  centerId: string,
): Promise<{ center: Center; inventory: InventoryRecord[] }> {
  return apiFetch<{ center: Center; inventory: InventoryRecord[] }>(`/centers/${centerId}`);
}

export function createCenter(payload: CreateCenterPayload): Promise<{ center: Center }> {
  return apiFetch<{ center: Center }>('/centers', {
    method: 'POST',
    body: JSON.stringify(payload),
    idempotencyKey: generateIdempotencyKey('center-create'),
  });
}

export function assignCenterManagers(
  centerId: string,
  managerIds: string[],
): Promise<{ center: Center }> {
  return apiFetch<{ center: Center }>(`/centers/${centerId}/managers`, {
    method: 'PATCH',
    body: JSON.stringify({ managerIds }),
  });
}
