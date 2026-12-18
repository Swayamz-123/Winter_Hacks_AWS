import { Router } from 'express';
import {
  cancelPickup,
  claimPickup,
  collectPickup,
  confirmDeliveryReceipt,
  createEvidenceUploadUrl,
  deliverPickup,
  getEvidenceStatus,
  getEvidenceViewUrl,
  getPickup,
  listCenterPickups,
  listMyAssignments,
  listOpenPickups,
  reassignPickup,
  recordEvidenceMetadata,
} from '../controllers/pickup.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import {
  cancelPickupSchema,
  confirmReceiptSchema,
  evidenceUploadUrlSchema,
  openPickupsQuerySchema,
  reassignPickupSchema,
  recordEvidenceSchema,
} from '../validators/pickup.validator.js';
import { validateRequest } from '../validators/validate.js';

const pickupRouter = Router();

pickupRouter.use(requireAuth);

pickupRouter.get('/open', validateRequest({ query: openPickupsQuerySchema }), listOpenPickups);
pickupRouter.get('/my-assignments', requireRole('VOLUNTEER', 'ADMIN'), listMyAssignments);
pickupRouter.get('/evidence/status', getEvidenceStatus);
pickupRouter.get('/center/:centerId', requireRole('ADMIN', 'CENTER_MANAGER'), listCenterPickups);
pickupRouter.get('/:pickupId', getPickup);

pickupRouter.post('/:pickupId/claim', requireRole('VOLUNTEER'), claimPickup);
pickupRouter.post('/:pickupId/collect', requireRole('VOLUNTEER'), collectPickup);
pickupRouter.post('/:pickupId/deliver', requireRole('VOLUNTEER'), deliverPickup);
pickupRouter.post(
  '/:pickupId/confirm-receipt',
  requireRole('SHELTER_COORDINATOR', 'ADMIN'),
  validateRequest({ body: confirmReceiptSchema }),
  confirmDeliveryReceipt,
);
pickupRouter.post(
  '/:pickupId/evidence/upload-url',
  requireRole('VOLUNTEER', 'ADMIN'),
  validateRequest({ body: evidenceUploadUrlSchema }),
  createEvidenceUploadUrl,
);
pickupRouter.post(
  '/:pickupId/evidence',
  requireRole('VOLUNTEER', 'ADMIN'),
  validateRequest({ body: recordEvidenceSchema }),
  recordEvidenceMetadata,
);
pickupRouter.get('/:pickupId/evidence/view-url', getEvidenceViewUrl);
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
