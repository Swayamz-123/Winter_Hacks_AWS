import { z } from 'zod';
import { ITEM_TYPES } from '../types/domain.js';

export const openPickupsQuerySchema = z
  .object({
    region: z.string().trim().min(1).max(64).optional(),
    itemType: z.enum(ITEM_TYPES).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    maxDistanceKm: z.coerce.number().positive().max(20000).optional(),
    sortBy: z.enum(['distance', 'urgency', 'availability']).optional(),
  })
  .superRefine((val, ctx) => {
    const hasLat = val.lat !== undefined;
    const hasLng = val.lng !== undefined;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: 'custom',
        path: [hasLat ? 'lng' : 'lat'],
        message: 'Both lat and lng are required when filtering by coordinates',
      });
    }
    if (val.maxDistanceKm !== undefined && (!hasLat || !hasLng)) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxDistanceKm'],
        message: 'Both lat and lng are required when maxDistanceKm is specified',
      });
    }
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

export const ALLOWED_EVIDENCE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024; // 5 MB

export const evidenceUploadUrlSchema = z.object({
  contentType: z.enum(ALLOWED_EVIDENCE_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_EVIDENCE_BYTES),
  fileName: z.string().trim().min(1).max(120),
});

export const recordEvidenceSchema = z.object({
  objectKey: z.string().trim().min(1).max(300),
  contentType: z.enum(ALLOWED_EVIDENCE_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_EVIDENCE_BYTES),
  note: z.string().trim().max(300).optional(),
});

export const confirmReceiptSchema = z
  .object({
    note: z.string().trim().max(300).optional(),
  })
  .optional()
  .default({});

export type OpenPickupsQuery = z.infer<typeof openPickupsQuerySchema>;
export type CancelPickupInput = z.infer<typeof cancelPickupSchema>;
export type ReassignPickupInput = z.infer<typeof reassignPickupSchema>;
export type EvidenceUploadUrlInput = z.infer<typeof evidenceUploadUrlSchema>;
export type RecordEvidenceInput = z.infer<typeof recordEvidenceSchema>;
export type ConfirmReceiptInput = z.infer<typeof confirmReceiptSchema>;
