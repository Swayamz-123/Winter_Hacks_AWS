import { Router } from 'express';
import { devLogin, getMe } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { devLoginSchema } from '../validators/auth.validator.js';
import { validateRequest } from '../validators/validate.js';

const authRouter = Router();

authRouter.post('/dev-login', validateRequest({ body: devLoginSchema }), devLogin);
authRouter.get('/me', requireAuth, getMe);

export default authRouter;
