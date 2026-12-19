import { ApiError, apiFetch, setStoredToken } from '../../services/apiClient';
import type { AuthUser, UserRole } from '../../types/domain';

export const AUTH_MODE =
  import.meta.env.VITE_AUTH_MODE === 'cognito' ? 'cognito' : 'dev';

export interface DevLoginPayload {
  userId: string;
  role: UserRole;
  email?: string;
  name?: string;
}

export interface LoginResponse {
  token: string;
  tokenType: string;
  user: AuthUser;
}

export function devLoginRequest(payload: DevLoginPayload): Promise<LoginResponse> {
  return apiFetch<LoginResponse>('/auth/dev-login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Authenticates against Amazon Cognito USER_PASSWORD_AUTH and verifies claims via /auth/me.
 */
export async function cognitoLoginRequest(
  email: string,
  password: string,
): Promise<LoginResponse> {
  const region = import.meta.env.VITE_COGNITO_REGION || 'ap-south-1';
  const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID;

  if (!clientId) {
    throw new ApiError(
      'VITE_COGNITO_CLIENT_ID is not configured',
      500,
      'COGNITO_NOT_CONFIGURED',
    );
  }

  const cognitoRes = await fetch(
    `https://cognito-idp.${region}.amazonaws.com/`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.InitiateAuth',
      },
      body: JSON.stringify({
        AuthFlow: 'USER_PASSWORD_AUTH',
        ClientId: clientId,
        AuthParameters: {
          USERNAME: email,
          PASSWORD: password,
        },
      }),
    },
  );

  const cognitoBody = (await cognitoRes.json()) as {
    AuthenticationResult?: { IdToken?: string };
    message?: string;
    __type?: string;
  };

  if (!cognitoRes.ok || !cognitoBody.AuthenticationResult?.IdToken) {
    throw new ApiError(
      cognitoBody.message ?? 'Cognito authentication failed',
      cognitoRes.status || 401,
      cognitoBody.__type ?? 'COGNITO_AUTH_FAILED',
    );
  }

  const idToken = cognitoBody.AuthenticationResult.IdToken;
  setStoredToken(idToken);
  try {
    const me = await fetchCurrentUser();
    return {
      token: idToken,
      tokenType: 'Bearer',
      user: me.user,
    };
  } catch (err) {
    setStoredToken(null);
    throw err;
  }
}

export function fetchCurrentUser(): Promise<{ user: AuthUser }> {
  return apiFetch<{ user: AuthUser }>('/auth/me');
}

export interface CognitoUserSummary {
  username: string;
  sub?: string;
  email?: string;
  name?: string;
  status?: string;
  enabled: boolean;
  groups: string[];
}

export interface CreateCognitoUserPayload {
  email: string;
  password: string;
  role: UserRole;
  name?: string;
}

export function listCognitoUsers(): Promise<{ users: CognitoUserSummary[] }> {
  return apiFetch<{ users: CognitoUserSummary[] }>('/auth/users');
}

export function createCognitoUser(
  payload: CreateCognitoUserPayload,
): Promise<{ user: CognitoUserSummary }> {
  return apiFetch<{ user: CognitoUserSummary }>('/auth/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function assignCognitoUserRole(
  username: string,
  role: UserRole,
): Promise<{ username: string; role: UserRole }> {
  return apiFetch<{ username: string; role: UserRole }>(
    `/auth/users/${encodeURIComponent(username)}/role`,
    {
      method: 'PUT',
      body: JSON.stringify({ role }),
    },
  );
}
