import type { UserRole } from '../types/domain.js';

export interface AuthenticatedUser {
  userId: string;
  role: UserRole;
  email?: string;
  name?: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}
