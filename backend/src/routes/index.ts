import { Router } from 'express';
import allocationRouter from './allocation.routes.js';
import authRouter from './auth.routes.js';
import centerRouter from './center.routes.js';
import healthRouter from './health.routes.js';
import operationRouter from './operation.routes.js';
import pickupRouter from './pickup.routes.js';
import shelterRouter from './shelter.routes.js';

const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/centers', centerRouter);
apiRouter.use('/shelters', shelterRouter);
apiRouter.use('/allocations', allocationRouter);
apiRouter.use('/pickups', pickupRouter);
apiRouter.use('/operations', operationRouter);

export default apiRouter;
