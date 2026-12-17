import { z } from 'zod';
import { USER_ROLES } from '../types/domain.js';

export const devLoginSchema = z.object({
  userId: z.string().trim().min(1).max(128),
  role: z.enum(USER_ROLES),
  email: z.string().trim().email().optional(),
  name: z.string().trim().min(1).max(120).optional(),
});

export type DevLoginInput = z.infer<typeof devLoginSchema>;

export const assignUserRoleSchema = z.object({
  role: z.enum(USER_ROLES),
});

export type AssignUserRoleInput = z.infer<typeof assignUserRoleSchema>;
