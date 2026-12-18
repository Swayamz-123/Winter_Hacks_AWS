import { Router } from 'express';
import {
  approveReallocation,
  confirmAllocation,
  getAllocationSuggestions,
  getReallocationRecommendations,
} from '../controllers/allocation.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import {
  approveReallocationSchema,
  confirmAllocationSchema,
  suggestionsQuerySchema,
} from '../validators/allocation.validator.js';
import { validateRequest } from '../validators/validate.js';

const allocationRouter = Router();

allocationRouter.use(requireAuth);
allocationRouter.use(requireRole('ADMIN'));

allocationRouter.get(
  '/suggestions',
  validateRequest({ query: suggestionsQuerySchema }),
  getAllocationSuggestions,
);
allocationRouter.post(
  '/confirm',
  validateRequest({ body: confirmAllocationSchema }),
  confirmAllocation,
);
allocationRouter.get(
  '/reallocation-recommendations',
  validateRequest({ query: suggestionsQuerySchema }),
  getReallocationRecommendations,
);
allocationRouter.post(
  '/reallocate',
  validateRequest({ body: approveReallocationSchema }),
  approveReallocation,
);

export default allocationRouter;
