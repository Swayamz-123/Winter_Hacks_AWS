import { Router } from 'express';
import { listRecentAudits } from '../controllers/operation.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';

const operationRouter = Router();

operationRouter.use(requireAuth);
operationRouter.use(requireRole('ADMIN'));

operationRouter.get('/audits', listRecentAudits);

export default operationRouter;
