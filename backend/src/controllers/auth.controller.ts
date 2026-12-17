import type { Request, Response } from 'express';
import { issueDevToken } from '../services/auth.service.js';
import type { DevLoginInput } from '../validators/auth.validator.js';

export function devLogin(req: Request, res: Response): void {
  const body = req.body as DevLoginInput;
  const user = {
    userId: body.userId,
    role: body.role,
    ...(body.email ? { email: body.email } : {}),
    ...(body.name ? { name: body.name } : {}),
  };

  const token = issueDevToken(user);
  res.status(200).json({
    token,
    tokenType: 'Bearer',
    user,
  });
}

export function getMe(req: Request, res: Response): void {
  res.status(200).json({
    user: req.user,
  });
}
