import { Router } from 'express';
import {
  assignUserRole,
  createUser,
  devLogin,
  getMe,
  listUsers,
} from '../controllers/auth.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import { createRateLimiter } from '../middleware/rateLimit.middleware.js';
import {
  assignUserRoleSchema,
  createUserSchema,
  devLoginSchema,
} from '../validators/auth.validator.js';
import { validateRequest } from '../validators/validate.js';

const authRouter = Router();
const authRateLimit = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyPrefix: 'auth',
});

authRouter.post('/dev-login', authRateLimit, validateRequest({ body: devLoginSchema }), devLogin);
authRouter.get('/me', requireAuth, getMe);
authRouter.get('/users', requireAuth, requireRole('ADMIN'), listUsers);
authRouter.post(
  '/users',
  authRateLimit,
  requireAuth,
  requireRole('ADMIN'),
  validateRequest({ body: createUserSchema }),
  createUser,
);
authRouter.put(
  '/users/:username/role',
  authRateLimit,
  requireAuth,
  requireRole('ADMIN'),
  validateRequest({ body: assignUserRoleSchema }),
  assignUserRole,
);

export default authRouter;
