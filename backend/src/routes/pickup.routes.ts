import { Router } from 'express';
import {
  cancelPickup,
  claimPickup,
  collectPickup,
  deliverPickup,
  getPickup,
  listCenterPickups,
  listMyAssignments,
  listOpenPickups,
  reassignPickup,
} from '../controllers/pickup.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import {
  cancelPickupSchema,
  openPickupsQuerySchema,
  reassignPickupSchema,
} from '../validators/pickup.validator.js';
import { validateRequest } from '../validators/validate.js';

const pickupRouter = Router();

pickupRouter.use(requireAuth);

pickupRouter.get('/open', validateRequest({ query: openPickupsQuerySchema }), listOpenPickups);
pickupRouter.get('/my-assignments', requireRole('VOLUNTEER', 'ADMIN'), listMyAssignments);
pickupRouter.get('/center/:centerId', requireRole('ADMIN', 'CENTER_MANAGER'), listCenterPickups);
pickupRouter.get('/:pickupId', getPickup);

pickupRouter.post('/:pickupId/claim', requireRole('VOLUNTEER'), claimPickup);
pickupRouter.post('/:pickupId/collect', requireRole('VOLUNTEER'), collectPickup);
pickupRouter.post('/:pickupId/deliver', requireRole('VOLUNTEER'), deliverPickup);
pickupRouter.post(
  '/:pickupId/cancel',
  requireRole('ADMIN'),
  validateRequest({ body: cancelPickupSchema }),
  cancelPickup,
);
pickupRouter.post(
  '/:pickupId/reassign',
  requireRole('ADMIN'),
  validateRequest({ body: reassignPickupSchema }),
  reassignPickup,
);

export default pickupRouter;
