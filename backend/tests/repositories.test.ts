import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../src/middleware/notFound.middleware.js';
import {
  CenterRepository,
  InventoryRepository,
  OperationRepository,
  PickupTaskRepository,
  ShelterDemandRepository,
  ShelterRepository,
} from '../src/repositories/index.js';

function createMockDocClient(sendImpl: (cmd: unknown) => Promise<unknown>) {
  return {
    send: vi.fn(sendImpl),
  } as unknown as DynamoDBDocumentClient;
}

describe('Phase 1 DynamoDB Repositories', () => {
  it('CenterRepository uses conditional PutCommand and maps duplicate key to 409', async () => {
    const mockClient = createMockDocClient(async () => {
      throw new ConditionalCheckFailedException({
        $metadata: {},
        message: 'Conditional check failed',
      });
    });

    const repo = new CenterRepository(mockClient, 'BlanketRun-Centers');

    await expect(
      repo.create({
        centerId: 'c-1',
        name: 'North Hub',
        address: '123 Main St',
        region: 'default',
        latitude: 28.6,
        longitude: 77.2,
        managerIds: ['mgr-1'],
        isActive: true,
        createdAt: '2026-12-17T00:00:00.000Z',
        updatedAt: '2026-12-17T00:00:00.000Z',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    } satisfies Partial<AppError>);
  });

  it('PickupTaskRepository queries OpenPickupsByRegionIndex without scanning', async () => {
    const mockClient = createMockDocClient(async () => ({ Items: [] }));
    const repo = new PickupTaskRepository(mockClient, 'BlanketRun-PickupTasks');

    const items = await repo.listOpenByRegion('north');
    expect(items).toEqual([]);

    const sentCommand = (mockClient.send as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as {
      input: Record<string, unknown>;
    };
    expect(sentCommand.input.IndexName).toBe('OpenPickupsByRegionIndex');
    expect(sentCommand.input.KeyConditionExpression).toContain('begins_with(statusCreatedAt');
  });

  it('InventoryRepository queries by centerId and ItemTypeIndex', async () => {
    const mockClient = createMockDocClient(async () => ({ Items: [] }));
    const repo = new InventoryRepository(mockClient, 'BlanketRun-Inventory');

    await repo.listByCenter('c-1');
    await repo.listByItemType('BLANKETS');

    const calls = (mockClient.send as ReturnType<typeof vi.fn>).mock.calls;
    expect((calls[0]?.[0] as { input: Record<string, unknown> }).input.KeyConditionExpression).toBe(
      'centerId = :centerId',
    );
    expect((calls[1]?.[0] as { input: Record<string, unknown> }).input.IndexName).toBe(
      'ItemTypeIndex',
    );
  });

  it('ShelterRepository and ShelterDemandRepository query GSIs cleanly', async () => {
    const mockClient = createMockDocClient(async () => ({ Items: [] }));
    const shelterRepo = new ShelterRepository(mockClient, 'BlanketRun-Shelters');
    const demandRepo = new ShelterDemandRepository(mockClient, 'BlanketRun-ShelterDemand');

    await shelterRepo.listByRegion('default');
    await demandRepo.listByStatus('UNMET');

    const calls = (mockClient.send as ReturnType<typeof vi.fn>).mock.calls;
    expect((calls[0]?.[0] as { input: Record<string, unknown> }).input.IndexName).toBe('RegionIndex');
    expect((calls[1]?.[0] as { input: Record<string, unknown> }).input.IndexName).toBe('StatusIndex');
  });

  it('OperationRepository queries idempotency keys and entity audit logs', async () => {
    const mockClient = createMockDocClient(async () => ({ Item: undefined, Items: [] }));
    const repo = new OperationRepository(mockClient, 'BlanketRun-Operations');

    const idem = await repo.getIdempotencyRecord('user-1', 'key-1');
    expect(idem).toBeNull();

    const audits = await repo.listAuditByEntity('PICKUP', 'p-1');
    expect(audits).toEqual([]);
  });
});
