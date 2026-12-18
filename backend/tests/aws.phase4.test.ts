import type { APIGatewayProxyEventV2, Context, DynamoDBStreamEvent } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';
import { handler as apiLambdaHandler } from '../src/lambda.js';
import {
  mapCognitoClaimsToUser,
  verifyClaimsWithStatus,
} from '../src/services/cognito.service.js';
import {
  parseOperationsStreamEvent,
  processOperationsStream,
} from '../src/streamHandler.js';
import { createUserSchema } from '../src/validators/auth.validator.js';

describe('Phase 4 AWS Cognito & Lambda Integration', () => {
  it('maps Cognito groups using role precedence and rejects users without valid groups', () => {
    const admin = mapCognitoClaimsToUser({
      sub: 'user-sub-1',
      email: 'admin@example.com',
      'cognito:groups': ['VOLUNTEER', 'ADMIN'],
    });
    expect(admin).toEqual({
      userId: 'user-sub-1',
      role: 'ADMIN',
      email: 'admin@example.com',
    });

    const volunteer = mapCognitoClaimsToUser({
      sub: 'user-sub-2',
      'cognito:groups': ['VOLUNTEER'],
    });
    expect(volunteer.role).toBe('VOLUNTEER');

    expect(() =>
      mapCognitoClaimsToUser({
        sub: 'user-sub-3',
        'cognito:groups': ['UNKNOWN_GROUP'],
      }),
    ).toThrow(/not assigned to a valid Blanket Run role group/);

    expect(() =>
      mapCognitoClaimsToUser({
        sub: 'user-sub-4',
        token_use: 'access',
        'cognito:groups': ['ADMIN'],
      }),
    ).toThrow(/token_use must be id/);
  });

  it('rejects disabled Cognito users even with valid role claims', async () => {
    await expect(
      verifyClaimsWithStatus(
        {
          sub: 'disabled-sub',
          email: 'disabled@example.com',
          token_use: 'id',
          'cognito:groups': ['ADMIN'],
        },
        async () => false,
      ),
    ).rejects.toThrow(/disabled/i);

    const activeUser = await verifyClaimsWithStatus(
      {
        sub: 'active-sub',
        email: 'active@example.com',
        token_use: 'id',
        'cognito:groups': ['VOLUNTEER'],
      },
      async () => true,
    );
    expect(activeUser.role).toBe('VOLUNTEER');
  });

  it('handles API Gateway HTTP API v2 events through serverless-express v5 and Express 5', async () => {
    const event = {
      version: '2.0',
      routeKey: '$default',
      rawPath: '/api/v1/health',
      rawQueryString: '',
      headers: {
        host: 'example.execute-api.ap-south-1.amazonaws.com',
      },
      requestContext: {
        accountId: '123456789012',
        apiId: 'api-id',
        domainName: 'example.execute-api.ap-south-1.amazonaws.com',
        domainPrefix: 'example',
        http: {
          method: 'GET',
          path: '/api/v1/health',
          protocol: 'HTTP/1.1',
          sourceIp: '127.0.0.1',
          userAgent: 'vitest',
        },
        requestId: 'req-1',
        routeKey: '$default',
        stage: '$default',
        time: '17/Dec/2026:12:00:00 +0000',
        timeEpoch: 1797508800000,
      },
      isBase64Encoded: false,
    } as unknown as APIGatewayProxyEventV2;

    const context = {
      awsRequestId: 'aws-req-1',
      functionName: 'blanket-run-dev-api',
      getRemainingTimeInMillis: () => 5000,
    } as unknown as Context;

    const result = (await apiLambdaHandler(event, context)) as {
      statusCode: number;
      body: string;
    };

    expect(result.statusCode).toBe(200);
    const parsed = JSON.parse(result.body) as { status: string; service: string };
    expect(parsed.status).toBe('healthy');
    expect(parsed.service).toBe('winter-hacks-backend');
  });

  it('parses DynamoDB Stream audit events and flags over-allocations as WARN', async () => {
    const streamEvent: DynamoDBStreamEvent = {
      Records: [
        {
          eventID: 'evt-1',
          eventName: 'INSERT',
          dynamodb: {
            NewImage: {
              pk: { S: 'AUDIT#SHELTER_DEMAND#s1#BLANKETS' },
              sk: { S: '2026-12-17T12:00:00.000Z#1' },
              recordType: { S: 'AUDIT' },
              action: { S: 'DEMAND_UPDATED_OVER_ALLOCATED' },
              entityType: { S: 'SHELTER_DEMAND' },
              entityId: { S: 's1#BLANKETS' },
              actorId: { S: 'coord-1' },
            },
          },
        },
        {
          eventID: 'evt-2',
          eventName: 'INSERT',
          dynamodb: {
            NewImage: {
              pk: { S: 'IDEM#u1#k1' },
              sk: { S: 'META' },
              recordType: { S: 'IDEMPOTENCY' },
            },
          },
        },
      ],
    };

    const parsed = parseOperationsStreamEvent(streamEvent);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      eventID: 'evt-1',
      action: 'DEMAND_UPDATED_OVER_ALLOCATED',
      severity: 'WARN',
    });

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await processOperationsStream(streamEvent, { skipNotifications: true });
    expect(res).toEqual({ processed: 1, notificationsWritten: 0, batchItemFailures: [] });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });

  it('validates Cognito user creation password policy', () => {
    expect(() =>
      createUserSchema.parse({
        email: 'mgr@blanketrun.local',
        password: 'weak',
        role: 'CENTER_MANAGER',
      }),
    ).toThrow();

    const valid = createUserSchema.parse({
      email: 'mgr@blanketrun.local',
      password: 'StrongPassword1',
      role: 'CENTER_MANAGER',
    });
    expect(valid.role).toBe('CENTER_MANAGER');
  });
});
