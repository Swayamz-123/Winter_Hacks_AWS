import { Router } from 'express';
import {
  assignUserRole,
  devLogin,
  getMe,
  listUsers,
} from '../controllers/auth.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import {
  assignUserRoleSchema,
  devLoginSchema,
} from '../validators/auth.validator.js';
import { validateRequest } from '../validators/validate.js';

const authRouter = Router();

authRouter.post('/dev-login', validateRequest({ body: devLoginSchema }), devLogin);
authRouter.get('/me', requireAuth, getMe);
authRouter.get('/users', requireAuth, requireRole('ADMIN'), listUsers);
authRouter.put(
  '/users/:username/role',
  requireAuth,
  requireRole('ADMIN'),
  validateRequest({ body: assignUserRoleSchema }),
  assignUserRole,
);

export default authRouter;
