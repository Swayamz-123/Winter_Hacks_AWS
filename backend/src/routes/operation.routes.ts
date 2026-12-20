import { Router } from 'express';
import {
  analyticsQuerySchema,
  auditLimitQuerySchema,
  getAdminAnalytics,
  listMyNotifications,
  listRecentAudits,
  markMyNotificationsRead,
  markNotificationsReadSchema,
  notifLimitQuerySchema,
} from '../controllers/operation.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import { validateRequest } from '../validators/validate.js';

const operationRouter = Router();

operationRouter.use(requireAuth);

operationRouter.get(
  '/audits',
  requireRole('ADMIN'),
  validateRequest({ query: auditLimitQuerySchema }),
  listRecentAudits,
);
operationRouter.get(
  '/analytics',
  requireRole('ADMIN'),
  validateRequest({ query: analyticsQuerySchema }),
  getAdminAnalytics,
);
operationRouter.get(
  '/notifications',
  validateRequest({ query: notifLimitQuerySchema }),
  listMyNotifications,
);
operationRouter.post(
  '/notifications/read',
  validateRequest({ body: markNotificationsReadSchema }),
  markMyNotificationsRead,
);

export default operationRouter;
