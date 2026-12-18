import { Router } from 'express';
import {
  analyticsQuerySchema,
  getAdminAnalytics,
  listMyNotifications,
  listRecentAudits,
  markMyNotificationsRead,
  markNotificationsReadSchema,
} from '../controllers/operation.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import { validateRequest } from '../validators/validate.js';

const operationRouter = Router();

operationRouter.use(requireAuth);

operationRouter.get('/audits', requireRole('ADMIN'), listRecentAudits);
operationRouter.get(
  '/analytics',
  requireRole('ADMIN'),
  validateRequest({ query: analyticsQuerySchema }),
  getAdminAnalytics,
);
operationRouter.get('/notifications', listMyNotifications);
operationRouter.post(
  '/notifications/read',
  validateRequest({ body: markNotificationsReadSchema }),
  markMyNotificationsRead,
);

export default operationRouter;
