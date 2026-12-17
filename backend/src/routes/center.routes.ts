import { Router } from 'express';
import {
  assignCenterManagers,
  createCenter,
  getCenter,
  listCenters,
} from '../controllers/center.controller.js';
import {
  listCenterInventory,
  receiveDonation,
  writeOffInventory,
} from '../controllers/inventory.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import {
  assignManagersSchema,
  createCenterSchema,
  regionQuerySchema,
} from '../validators/center.validator.js';
import { inventoryMutationSchema } from '../validators/inventory.validator.js';
import { validateRequest } from '../validators/validate.js';

const centerRouter = Router();

centerRouter.use(requireAuth);

centerRouter.get('/', validateRequest({ query: regionQuerySchema }), listCenters);
centerRouter.post(
  '/',
  requireRole('ADMIN'),
  validateRequest({ body: createCenterSchema }),
  createCenter,
);
centerRouter.get('/:centerId', getCenter);
centerRouter.patch(
  '/:centerId/managers',
  requireRole('ADMIN'),
  validateRequest({ body: assignManagersSchema }),
  assignCenterManagers,
);

centerRouter.get('/:centerId/inventory', listCenterInventory);
centerRouter.post(
  '/:centerId/inventory/receive',
  requireRole('ADMIN', 'CENTER_MANAGER'),
  validateRequest({ body: inventoryMutationSchema }),
  receiveDonation,
);
centerRouter.post(
  '/:centerId/inventory/write-off',
  requireRole('ADMIN', 'CENTER_MANAGER'),
  validateRequest({ body: inventoryMutationSchema }),
  writeOffInventory,
);

export default centerRouter;
