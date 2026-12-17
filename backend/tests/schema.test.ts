import { describe, expect, it } from 'vitest';
import { createDynamoDbClient } from '../src/config/dynamodb.js';
import { parseEnv } from '../src/config/env.js';
import { buildTableDefinitions } from '../src/db/tables.js';

describe('Environment validation (Phase 1)', () => {
  it('applies local defaults safely', () => {
    const config = parseEnv({});

    expect(config.AUTH_MODE).toBe('dev');
    expect(config.AWS_REGION).toBe('ap-south-1');
    expect(config.TABLE_CENTERS).toBe('BlanketRun-Centers');
    expect(config.TABLE_PICKUP_TASKS).toBe('BlanketRun-PickupTasks');
  });

  it('forbids dev auth mode when NODE_ENV=production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        AUTH_MODE: 'dev',
      }),
    ).toThrow(/AUTH_MODE=dev is forbidden/);
  });

  it('requires Cognito pool and client IDs when AUTH_MODE=cognito', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        AUTH_MODE: 'cognito',
      }),
    ).toThrow(/COGNITO_USER_POOL_ID/);
  });

  it('accepts production env with cognito config', () => {
    const config = parseEnv({
      NODE_ENV: 'production',
      AUTH_MODE: 'cognito',
      COGNITO_USER_POOL_ID: 'ap-south-1_example',
      COGNITO_CLIENT_ID: 'exampleclientid',
    });

    expect(config.AUTH_MODE).toBe('cognito');
    expect(config.DYNAMODB_ENDPOINT).toBeUndefined();
  });
});

describe('DynamoDB schema & client configuration', () => {
  it('defines all six logical tables and required GSIs', () => {
    const tables = buildTableDefinitions();
    const byName = new Map(tables.map((t) => [t.TableName, t]));

    expect(tables).toHaveLength(6);
    expect(byName.has('BlanketRun-Centers')).toBe(true);
    expect(byName.has('BlanketRun-Shelters')).toBe(true);
    expect(byName.has('BlanketRun-Inventory')).toBe(true);
    expect(byName.has('BlanketRun-ShelterDemand')).toBe(true);
    expect(byName.has('BlanketRun-PickupTasks')).toBe(true);
    expect(byName.has('BlanketRun-Operations')).toBe(true);

    const inventory = byName.get('BlanketRun-Inventory')!;
    expect(inventory.KeySchema).toEqual([
      { AttributeName: 'centerId', KeyType: 'HASH' },
      { AttributeName: 'itemType', KeyType: 'RANGE' },
    ]);

    const pickupTasks = byName.get('BlanketRun-PickupTasks')!;
    const pickupGsis = pickupTasks.GlobalSecondaryIndexes?.map((g) => g.IndexName) ?? [];
    expect(pickupGsis).toEqual(
      expect.arrayContaining([
        'OpenPickupsByRegionIndex',
        'VolunteerAssignmentsIndex',
        'ShelterHistoryIndex',
        'CenterPickupsIndex',
      ]),
    );
  });

  it('configures custom endpoint for local emulator and omits it in cloud config', async () => {
    const localEnv = parseEnv({
      DYNAMODB_ENDPOINT: 'http://localhost:8000',
      AWS_REGION: 'ap-south-1',
    });
    const localClient = createDynamoDbClient(localEnv);
    const localResolvedEndpoint = await localClient.config.endpoint?.();
    expect(localResolvedEndpoint?.hostname).toBe('localhost');
    expect(localResolvedEndpoint?.port).toBe(8000);

    const cloudEnv = parseEnv({
      NODE_ENV: 'production',
      AUTH_MODE: 'cognito',
      COGNITO_USER_POOL_ID: 'ap-south-1_abc',
      COGNITO_CLIENT_ID: 'client123',
      AWS_REGION: 'ap-south-1',
    });
    const cloudClient = createDynamoDbClient(cloudEnv);
    expect(cloudClient.config.endpoint).toBeUndefined();
  });
});
