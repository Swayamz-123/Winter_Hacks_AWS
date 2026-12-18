import { z } from 'zod';
import { ITEM_TYPES } from '../types/domain.js';

export const suggestionsQuerySchema = z.object({
  region: z.string().trim().min(1).max(64).optional(),
  itemType: z.enum(ITEM_TYPES).optional(),
});

export const confirmAllocationSchema = z.object({
  centerId: z.string().trim().min(1),
  shelterId: z.string().trim().min(1),
  itemType: z.enum(ITEM_TYPES),
  quantity: z.number().int().positive().max(100000),
});

export const approveReallocationSchema = z.object({
  pickupId: z.string().trim().min(1),
  targetShelterId: z.string().trim().min(1),
  quantity: z.number().int().positive().max(100000),
});

export type ConfirmAllocationInput = z.infer<typeof confirmAllocationSchema>;
export type ApproveReallocationInput = z.infer<typeof approveReallocationSchema>;
