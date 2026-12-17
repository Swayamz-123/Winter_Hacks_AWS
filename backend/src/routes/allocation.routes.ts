import { Router } from 'express';
import {
  confirmAllocation,
  getAllocationSuggestions,
} from '../controllers/allocation.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import {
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

export default allocationRouter;
