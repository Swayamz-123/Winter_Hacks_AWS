import { z } from 'zod';

export const createShelterSchema = z.object({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(3).max(250),
  region: z.string().trim().min(1).max(64).default('default'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  priority: z.number().int().min(1).max(5).default(3),
  coordinatorIds: z.array(z.string().trim().min(1)).default([]),
});

export const assignCoordinatorsSchema = z.object({
  coordinatorIds: z.array(z.string().trim().min(1)),
});

export type CreateShelterInput = z.infer<typeof createShelterSchema>;
export type AssignCoordinatorsInput = z.infer<typeof assignCoordinatorsSchema>;
