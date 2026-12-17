import { apiFetch, generateIdempotencyKey } from '../../services/apiClient';
import type { AuditEvent, ItemType, PickupTask } from '../../types/domain';

export interface OpenPickupsFilters {
  region?: string;
  itemType?: ItemType | '';
  lat?: string;
  lng?: string;
  maxDistanceKm?: string;
}

export function listOpenPickups(
  filters: OpenPickupsFilters,
): Promise<{ pickups: PickupTask[] }> {
  const params = new URLSearchParams();
  if (filters.region) params.set('region', filters.region);
  if (filters.itemType) params.set('itemType', filters.itemType);
  if (filters.lat) params.set('lat', filters.lat);
  if (filters.lng) params.set('lng', filters.lng);
  if (filters.maxDistanceKm) params.set('maxDistanceKm', filters.maxDistanceKm);

  return apiFetch<{ pickups: PickupTask[] }>(`/pickups/open?${params.toString()}`);
}

export function listMyAssignments(): Promise<{ pickups: PickupTask[] }> {
  return apiFetch<{ pickups: PickupTask[] }>('/pickups/my-assignments');
}

export function listCenterPickups(
  centerId: string,
): Promise<{ pickups: PickupTask[] }> {
  return apiFetch<{ pickups: PickupTask[] }>(`/pickups/center/${centerId}`);
}

export function claimPickup(pickupId: string): Promise<{ pickup: PickupTask }> {
  return apiFetch<{ pickup: PickupTask }>(`/pickups/${pickupId}/claim`, {
    method: 'POST',
    idempotencyKey: generateIdempotencyKey('claim'),
  });
}

export function collectPickup(pickupId: string): Promise<{ pickup: PickupTask }> {
  return apiFetch<{ pickup: PickupTask }>(`/pickups/${pickupId}/collect`, {
    method: 'POST',
    idempotencyKey: generateIdempotencyKey('collect'),
  });
}

export function deliverPickup(pickupId: string): Promise<{ pickup: PickupTask }> {
  return apiFetch<{ pickup: PickupTask }>(`/pickups/${pickupId}/deliver`, {
    method: 'POST',
    idempotencyKey: generateIdempotencyKey('deliver'),
  });
}

export function cancelPickup(
  pickupId: string,
  reason?: string,
): Promise<{ pickup: PickupTask }> {
  return apiFetch<{ pickup: PickupTask }>(`/pickups/${pickupId}/cancel`, {
    method: 'POST',
    body: JSON.stringify(reason ? { reason } : {}),
    idempotencyKey: generateIdempotencyKey('cancel'),
  });
}

export function reassignPickup(
  pickupId: string,
  targetShelterId: string,
): Promise<{ pickup: PickupTask }> {
  return apiFetch<{ pickup: PickupTask }>(`/pickups/${pickupId}/reassign`, {
    method: 'POST',
    body: JSON.stringify({ targetShelterId }),
    idempotencyKey: generateIdempotencyKey('reassign'),
  });
}

export function listRecentAudits(limit = 30): Promise<{ audits: AuditEvent[] }> {
  return apiFetch<{ audits: AuditEvent[] }>(`/operations/audits?limit=${limit}`);
}
