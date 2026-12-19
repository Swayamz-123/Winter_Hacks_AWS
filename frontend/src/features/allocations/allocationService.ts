import { apiFetch, generateIdempotencyKey } from '../../services/apiClient';
import type {
  AllocationSuggestion,
  ItemType,
  PickupTask,
  ReallocationRecommendation,
} from '../../types/domain';

export interface ConfirmAllocationPayload {
  centerId: string;
  shelterId: string;
  itemType: ItemType;
  quantity: number;
}

export interface ApproveReallocationPayload {
  pickupId: string;
  targetShelterId: string;
  quantity: number;
}

export function fetchAllocationSuggestions(
  region = 'default',
  itemType?: ItemType,
): Promise<{ suggestions: AllocationSuggestion[] }> {
  const params = new URLSearchParams({ region: region.trim() || 'default' });
  if (itemType) {
    params.set('itemType', itemType);
  }
  return apiFetch<{ suggestions: AllocationSuggestion[] }>(
    `/allocations/suggestions?${params.toString()}`,
  );
}

export function confirmAllocation(
  payload: ConfirmAllocationPayload,
): Promise<{ pickup: PickupTask }> {
  return apiFetch<{ pickup: PickupTask }>('/allocations/confirm', {
    method: 'POST',
    body: JSON.stringify(payload),
    idempotencyKey: generateIdempotencyKey('alloc-confirm'),
  });
}

export function fetchReallocationRecommendations(
  region = 'default',
  itemType?: ItemType,
): Promise<{ recommendations: ReallocationRecommendation[] }> {
  const params = new URLSearchParams({ region: region.trim() || 'default' });
  if (itemType) {
    params.set('itemType', itemType);
  }
  return apiFetch<{ recommendations: ReallocationRecommendation[] }>(
    `/allocations/reallocation-recommendations?${params.toString()}`,
  );
}

export function approveReallocation(
  payload: ApproveReallocationPayload,
): Promise<{
  sourcePickup: PickupTask;
  reallocatedPickup: PickupTask;
  reallocatedQty: number;
  mode: 'FULL_REASSIGN' | 'SPLIT_OPEN_PICKUP';
}> {
  return apiFetch('/allocations/reallocate', {
    method: 'POST',
    body: JSON.stringify(payload),
    idempotencyKey: generateIdempotencyKey('realloc-approve'),
  });
}
