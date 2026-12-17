import { z } from 'zod';
import { ITEM_TYPES } from '../types/domain.js';

export const demandItemParamsSchema = z.object({
  shelterId: z.string().trim().min(1),
  itemType: z.enum(ITEM_TYPES),
});

export const upsertDemandSchema = z.object({
  requestedQty: z.number().int().min(0).max(100000),
});

export type UpsertDemandInput = z.infer<typeof upsertDemandSchema>;
