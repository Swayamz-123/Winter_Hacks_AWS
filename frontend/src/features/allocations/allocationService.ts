import { apiFetch, generateIdempotencyKey } from '../../services/apiClient';
import type {
  AllocationSuggestion,
  ItemType,
  PickupTask,
} from '../../types/domain';

export interface ConfirmAllocationPayload {
  centerId: string;
  shelterId: string;
  itemType: ItemType;
  quantity: number;
}

export function fetchAllocationSuggestions(
  region = 'default',
  itemType?: ItemType,
): Promise<{ suggestions: AllocationSuggestion[] }> {
  const params = new URLSearchParams({ region });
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
