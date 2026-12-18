import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  AdminGetUserCommand,
  AdminListGroupsForUserCommand,
  AdminRemoveUserFromGroupCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { env } from '../config/env.js';
import { AppError } from '../middleware/notFound.middleware.js';
import type { AuthenticatedUser } from '../types/auth.js';
import { USER_ROLES, type UserRole } from '../types/domain.js';

export interface CognitoTokenClaims {
  sub: string;
  email?: string;
  name?: string;
  token_use?: string;
  'cognito:username'?: string;
  'cognito:groups'?: string[];
}

/**
 * Maps verified Cognito ID token claims to an AuthenticatedUser using role precedence.
 */
export function mapCognitoClaimsToUser(claims: CognitoTokenClaims): AuthenticatedUser {
  if (claims.token_use && claims.token_use !== 'id') {
    throw new AppError('Cognito token_use must be id', 401, 'INVALID_TOKEN');
  }

  const groups = Array.isArray(claims['cognito:groups']) ? claims['cognito:groups'] : [];

  // Precedence order matches USER_ROLES: ADMIN > CENTER_MANAGER > SHELTER_COORDINATOR > VOLUNTEER
  const matchedRole = USER_ROLES.find((role) => groups.includes(role));
  if (!matchedRole) {
    throw new AppError(
      'Authenticated Cognito user is not assigned to a valid Blanket Run role group',
      403,
      'NO_VALID_ROLE_GROUP',
    );
  }

  return {
    userId: claims.sub,
    role: matchedRole,
    ...(claims.email ? { email: claims.email } : {}),
    ...(claims.name ? { name: claims.name } : {}),
  };
}

let cachedVerifier: ReturnType<typeof CognitoJwtVerifier.create> | undefined;
const userEnabledCache = new Map<string, { enabled: boolean; expiresAt: number }>();
const USER_STATUS_CACHE_TTL_MS = 30_000;

function getCognitoVerifier() {
  if (!env.COGNITO_USER_POOL_ID || !env.COGNITO_CLIENT_ID) {
    throw new AppError(
      'Cognito environment variables are not configured',
      500,
      'AUTH_NOT_CONFIGURED',
    );
  }

  if (!cachedVerifier) {
    cachedVerifier = CognitoJwtVerifier.create({
      userPoolId: env.COGNITO_USER_POOL_ID,
      tokenUse: 'id',
      clientId: env.COGNITO_CLIENT_ID,
    });
  }

  return cachedVerifier;
}

export type CognitoUserStatusChecker = (username: string) => Promise<boolean>;

/**
 * Checks whether a Cognito user is enabled via AdminGetUser (cached briefly to bound latency).
 */
export async function checkCognitoUserEnabled(username: string): Promise<boolean> {
  const now = Date.now();
  const cached = userEnabledCache.get(username);
  if (cached && cached.expiresAt > now) {
    return cached.enabled;
  }

  if (!env.COGNITO_USER_POOL_ID) {
    return true;
  }

  const client = new CognitoIdentityProviderClient({ region: env.AWS_REGION });
  try {
    const res = await client.send(
      new AdminGetUserCommand({
        UserPoolId: env.COGNITO_USER_POOL_ID,
        Username: username,
      }),
    );
    const enabled = res.Enabled ?? true;
    userEnabledCache.set(username, { enabled, expiresAt: now + USER_STATUS_CACHE_TTL_MS });
    return enabled;
  } catch (error) {
    const errName =
      typeof error === 'object' && error !== null && 'name' in error
        ? String((error as { name: unknown }).name)
        : '';
    if (errName === 'UserNotFoundException') {
      return false;
    }
    throw error;
  }
}

/**
 * Validates mapped Cognito ID token claims and confirms the user account is enabled.
 */
export async function verifyClaimsWithStatus(
  payload: CognitoTokenClaims,
  statusChecker: CognitoUserStatusChecker = checkCognitoUserEnabled,
): Promise<AuthenticatedUser> {
  const user = mapCognitoClaimsToUser(payload);
  const lookupUsername = payload['cognito:username'] ?? payload.email ?? payload.sub;
  const isEnabled = await statusChecker(lookupUsername);
  if (!isEnabled) {
    throw new AppError('User account is disabled', 403, 'USER_DISABLED');
  }
  return user;
}

/**
 * Verifies a Cognito ID JWT against the configured User Pool, validates enabled status, and returns role claims.
 */
export async function verifyCognitoToken(
  token: string,
  statusChecker: CognitoUserStatusChecker = checkCognitoUserEnabled,
): Promise<AuthenticatedUser> {
  try {
    const verifier = getCognitoVerifier();
    const payload = (await verifier.verify(token)) as unknown as CognitoTokenClaims;
    return await verifyClaimsWithStatus(payload, statusChecker);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError('Invalid or expired Cognito token', 401, 'INVALID_TOKEN');
  }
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

function mapCognitoError(error: unknown): never {
  if (error instanceof AppError) {
    throw error;
  }
  const errName =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name: unknown }).name)
      : '';
  const errMessage =
    error instanceof Error ? error.message : 'Cognito operation failed';

  if (errName === 'UsernameExistsException') {
    throw new AppError('A user with this email already exists', 409, 'USER_EXISTS');
  }
  if (errName === 'InvalidPasswordException' || errName === 'InvalidParameterException') {
    throw new AppError(errMessage, 400, 'INVALID_COGNITO_PARAMETER');
  }
  if (errName === 'UserNotFoundException') {
    throw new AppError('Cognito user not found', 404, 'USER_NOT_FOUND');
  }

  throw error;
}

function getCognitoClient() {
  if (env.AUTH_MODE !== 'cognito' || !env.COGNITO_USER_POOL_ID) {
    throw new AppError(
      'Cognito user management is only available when AUTH_MODE=cognito',
      400,
      'COGNITO_NOT_ACTIVE',
    );
  }
  return {
    client: new CognitoIdentityProviderClient({ region: env.AWS_REGION }),
    userPoolId: env.COGNITO_USER_POOL_ID,
  };
}

/**
 * Lists Cognito users and their assigned Blanket Run role groups (Admin only).
 */
export async function listCognitoUsers(): Promise<CognitoUserSummary[]> {
  const { client, userPoolId } = getCognitoClient();
  const listRes = await client.send(
    new ListUsersCommand({
      UserPoolId: userPoolId,
      Limit: 60,
    }),
  );

  const users = listRes.Users ?? [];
  return Promise.all(
    users.map(async (u) => {
      const username = u.Username ?? '';
      const attrs = new Map((u.Attributes ?? []).map((a) => [a.Name, a.Value]));
      const groupsRes = await client.send(
        new AdminListGroupsForUserCommand({
          UserPoolId: userPoolId,
          Username: username,
        }),
      );
      const groups = (groupsRes.Groups ?? [])
        .map((g) => g.GroupName)
        .filter((g): g is string => Boolean(g));

      const sub = attrs.get('sub');
      const email = attrs.get('email');
      const name = attrs.get('name');

      return {
        username,
        ...(sub ? { sub } : {}),
        ...(email ? { email } : {}),
        ...(name ? { name } : {}),
        ...(u.UserStatus ? { status: u.UserStatus } : {}),
        enabled: u.Enabled ?? true,
        groups,
      };
    }),
  );
}

export interface CreateCognitoUserInput {
  email: string;
  password: string;
  role: UserRole;
  name?: string;
}

/**
 * Creates a Cognito user with a permanent password and assigns their role group (Admin only).
 */
export async function createCognitoUser(
  input: CreateCognitoUserInput,
): Promise<CognitoUserSummary> {
  const { client, userPoolId } = getCognitoClient();

  try {
    const attributes = [
      { Name: 'email', Value: input.email },
      { Name: 'email_verified', Value: 'true' },
      ...(input.name ? [{ Name: 'name', Value: input.name }] : []),
    ];

    const createdRes = await client.send(
      new AdminCreateUserCommand({
        UserPoolId: userPoolId,
        Username: input.email,
        UserAttributes: attributes,
        MessageAction: 'SUPPRESS',
      }),
    );

    await client.send(
      new AdminSetUserPasswordCommand({
        UserPoolId: userPoolId,
        Username: input.email,
        Password: input.password,
        Permanent: true,
      }),
    );

    await client.send(
      new AdminAddUserToGroupCommand({
        UserPoolId: userPoolId,
        Username: input.email,
        GroupName: input.role,
      }),
    );

    const createdAttrs = new Map(
      (createdRes.User?.Attributes ?? []).map((a) => [a.Name, a.Value]),
    );
    const sub = createdAttrs.get('sub');

    return {
      username: createdRes.User?.Username ?? input.email,
      ...(sub ? { sub } : {}),
      email: input.email,
      ...(input.name ? { name: input.name } : {}),
      status: 'CONFIRMED',
      enabled: true,
      groups: [input.role],
    };
  } catch (error) {
    mapCognitoError(error);
  }
}

/**
 * Replaces a Cognito user's Blanket Run role group assignment (Admin only).
 */
export async function assignCognitoUserRole(
  username: string,
  newRole: UserRole,
): Promise<{ username: string; role: UserRole }> {
  const { client, userPoolId } = getCognitoClient();

  try {
    const currentGroupsRes = await client.send(
      new AdminListGroupsForUserCommand({
        UserPoolId: userPoolId,
        Username: username,
      }),
    );

    const currentRoleGroups = (currentGroupsRes.Groups ?? [])
      .map((g) => g.GroupName)
      .filter((name): name is UserRole => Boolean(name && USER_ROLES.includes(name as UserRole)));

    for (const oldRole of currentRoleGroups) {
      if (oldRole !== newRole) {
        await client.send(
          new AdminRemoveUserFromGroupCommand({
            UserPoolId: userPoolId,
            Username: username,
            GroupName: oldRole,
          }),
        );
      }
    }

    if (!currentRoleGroups.includes(newRole)) {
      await client.send(
        new AdminAddUserToGroupCommand({
          UserPoolId: userPoolId,
          Username: username,
          GroupName: newRole,
        }),
      );
    }

    return { username, role: newRole };
  } catch (error) {
    mapCognitoError(error);
  }
}
