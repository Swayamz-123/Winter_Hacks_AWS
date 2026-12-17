import { apiFetch } from '../../services/apiClient';
import type { AuthUser, UserRole } from '../../types/domain';

export interface DevLoginPayload {
  userId: string;
  role: UserRole;
  email?: string;
  name?: string;
}

export interface DevLoginResponse {
  token: string;
  tokenType: string;
  user: AuthUser;
}

export function devLoginRequest(payload: DevLoginPayload): Promise<DevLoginResponse> {
  return apiFetch<DevLoginResponse>('/auth/dev-login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchCurrentUser(): Promise<{ user: AuthUser }> {
  return apiFetch<{ user: AuthUser }>('/auth/me');
}
