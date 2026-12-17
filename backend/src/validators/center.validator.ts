import { z } from 'zod';

export const createCenterSchema = z.object({
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().min(3).max(250),
  region: z.string().trim().min(1).max(64).default('default'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  managerIds: z.array(z.string().trim().min(1)).default([]),
});

export const assignManagersSchema = z.object({
  managerIds: z.array(z.string().trim().min(1)),
});

export const regionQuerySchema = z.object({
  region: z.string().trim().min(1).max(64).optional(),
});

export type CreateCenterInput = z.infer<typeof createCenterSchema>;
export type AssignManagersInput = z.infer<typeof assignManagersSchema>;
