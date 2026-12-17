import { apiFetch, generateIdempotencyKey } from '../../services/apiClient';
import type { InventoryRecord, ItemType } from '../../types/domain';

export interface InventoryMutationPayload {
  itemType: ItemType;
  quantity: number;
  note?: string;
}

export function listCenterInventory(
  centerId: string,
): Promise<{ inventory: InventoryRecord[] }> {
  return apiFetch<{ inventory: InventoryRecord[] }>(`/centers/${centerId}/inventory`);
}

export function receiveDonation(
  centerId: string,
  payload: InventoryMutationPayload,
): Promise<{ inventory: InventoryRecord }> {
  return apiFetch<{ inventory: InventoryRecord }>(
    `/centers/${centerId}/inventory/receive`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
      idempotencyKey: generateIdempotencyKey('recv'),
    },
  );
}

export function writeOffInventory(
  centerId: string,
  payload: InventoryMutationPayload,
): Promise<{ inventory: InventoryRecord }> {
  return apiFetch<{ inventory: InventoryRecord }>(
    `/centers/${centerId}/inventory/write-off`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
      idempotencyKey: generateIdempotencyKey('writeoff'),
    },
  );
}
