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

export const createUserSchema = z.object({
  email: z.string().trim().email(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
  role: z.enum(USER_ROLES),
  name: z.string().trim().min(1).max(120).optional(),
});

export type AssignUserRoleInput = z.infer<typeof assignUserRoleSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
