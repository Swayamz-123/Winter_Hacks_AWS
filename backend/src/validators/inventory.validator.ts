import { z } from 'zod';
import { ITEM_TYPES } from '../types/domain.js';

export const inventoryMutationSchema = z.object({
  itemType: z.enum(ITEM_TYPES),
  quantity: z.number().int().positive().max(100000),
  note: z.string().trim().max(300).optional(),
});

export type InventoryMutationInput = z.infer<typeof inventoryMutationSchema>;
