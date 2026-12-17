import { Router } from 'express';
import {
  getShelterOverAllocations,
  listAllOverAllocations,
  listShelterDemands,
  upsertShelterDemand,
} from '../controllers/demand.controller.js';
import {
  assignShelterCoordinators,
  createShelter,
  getShelter,
  listShelters,
} from '../controllers/shelter.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import { regionQuerySchema } from '../validators/center.validator.js';
import {
  demandItemParamsSchema,
  upsertDemandSchema,
} from '../validators/demand.validator.js';
import {
  assignCoordinatorsSchema,
  createShelterSchema,
} from '../validators/shelter.validator.js';
import { validateRequest } from '../validators/validate.js';

const shelterRouter = Router();

shelterRouter.use(requireAuth);

shelterRouter.get('/', validateRequest({ query: regionQuerySchema }), listShelters);
shelterRouter.get('/over-allocations/all', requireRole('ADMIN'), listAllOverAllocations);
shelterRouter.post(
  '/',
  requireRole('ADMIN'),
  validateRequest({ body: createShelterSchema }),
  createShelter,
);
shelterRouter.get('/:shelterId', getShelter);
shelterRouter.patch(
  '/:shelterId/coordinators',
  requireRole('ADMIN'),
  validateRequest({ body: assignCoordinatorsSchema }),
  assignShelterCoordinators,
);

shelterRouter.get('/:shelterId/demands', listShelterDemands);
shelterRouter.put(
  '/:shelterId/demands/:itemType',
  requireRole('ADMIN', 'SHELTER_COORDINATOR'),
  validateRequest({ params: demandItemParamsSchema, body: upsertDemandSchema }),
  upsertShelterDemand,
);
shelterRouter.get(
  '/:shelterId/over-allocations',
  requireRole('ADMIN', 'SHELTER_COORDINATOR'),
  getShelterOverAllocations,
);

export default shelterRouter;
