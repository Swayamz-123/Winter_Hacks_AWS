import { z } from 'zod';
import { ITEM_TYPES } from '../types/domain.js';

export const openPickupsQuerySchema = z.object({
  region: z.string().trim().min(1).max(64).optional(),
  itemType: z.enum(ITEM_TYPES).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  maxDistanceKm: z.coerce.number().positive().max(20000).optional(),
});

export const cancelPickupSchema = z
  .object({
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .optional()
  .default({});

export const reassignPickupSchema = z.object({
  targetShelterId: z.string().trim().min(1),
});

export type OpenPickupsQuery = z.infer<typeof openPickupsQuerySchema>;
export type CancelPickupInput = z.infer<typeof cancelPickupSchema>;
export type ReassignPickupInput = z.infer<typeof reassignPickupSchema>;
