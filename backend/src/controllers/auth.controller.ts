import type { Request, Response } from 'express';
import { issueDevToken } from '../services/auth.service.js';
import {
  assignCognitoUserRole,
  listCognitoUsers,
} from '../services/cognito.service.js';
import type {
  AssignUserRoleInput,
  DevLoginInput,
} from '../validators/auth.validator.js';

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

export async function listUsers(_req: Request, res: Response): Promise<void> {
  const users = await listCognitoUsers();
  res.status(200).json({ users });
}

export async function assignUserRole(req: Request, res: Response): Promise<void> {
  const username = req.params.username as string;
  const { role } = req.body as AssignUserRoleInput;
  const result = await assignCognitoUserRole(username, role);
  res.status(200).json(result);
}
