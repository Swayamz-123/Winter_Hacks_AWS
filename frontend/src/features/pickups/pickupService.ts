import { apiFetch, generateIdempotencyKey } from '../../services/apiClient';
import type { AuditEvent, ItemType, PickupTask } from '../../types/domain';

export type PickupSortBy = 'distance' | 'urgency' | 'availability';

export interface OpenPickupsFilters {
  region?: string;
  itemType?: ItemType | '';
  lat?: string;
  lng?: string;
  maxDistanceKm?: string;
  sortBy?: PickupSortBy;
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
  if (filters.sortBy) params.set('sortBy', filters.sortBy);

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

export function confirmDeliveryReceipt(
  pickupId: string,
  note?: string,
): Promise<{ pickup: PickupTask }> {
  return apiFetch<{ pickup: PickupTask }>(`/pickups/${pickupId}/confirm-receipt`, {
    method: 'POST',
    body: JSON.stringify(note ? { note } : {}),
    idempotencyKey: generateIdempotencyKey('confirm-receipt'),
  });
}

export function getEvidenceStatus(): Promise<{ enabled: boolean }> {
  return apiFetch<{ enabled: boolean }>('/pickups/evidence/status');
}

export function createEvidenceUploadUrl(
  pickupId: string,
  payload: { contentType: string; sizeBytes: number; fileName: string },
): Promise<{
  uploadUrl: string;
  objectKey: string;
  expiresInSeconds: number;
  requiredHeaders: { 'Content-Type': string };
}> {
  return apiFetch(`/pickups/${pickupId}/evidence/upload-url`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function uploadEvidenceFileToS3(
  uploadUrl: string,
  file: File,
  requiredHeaders: { 'Content-Type': string },
): Promise<void> {
  const targetUrl =
    import.meta.env.DEV && import.meta.env.VITE_USE_S3_PROXY === 'true'
      ? `/__s3-proxy?url=${encodeURIComponent(uploadUrl)}`
      : uploadUrl;
  const res = await fetch(targetUrl, {
    method: 'PUT',
    headers: requiredHeaders,
    body: file,
  });
  if (!res.ok) {
    throw new Error(`Direct S3 upload failed with status ${res.status}`);
  }
}

export function recordEvidenceMetadata(
  pickupId: string,
  payload: { objectKey: string; contentType: string; sizeBytes: number; note?: string },
): Promise<{ pickup: PickupTask }> {
  return apiFetch<{ pickup: PickupTask }>(`/pickups/${pickupId}/evidence`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getEvidenceViewUrl(
  pickupId: string,
): Promise<{ viewUrl: string; expiresInSeconds: number }> {
  return apiFetch(`/pickups/${pickupId}/evidence/view-url`);
}
