import {
  type DynamoDBDocumentClient,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES, type TableNames } from '../config/dynamodb.js';
import { AppError } from '../middleware/notFound.middleware.js';
import { OperationRepository } from '../repositories/operation.repository.js';
import { PickupTaskRepository } from '../repositories/pickupTask.repository.js';
import { ShelterRepository } from '../repositories/shelter.repository.js';
import { ShelterDemandRepository } from '../repositories/shelterDemand.repository.js';
import type { AuthenticatedUser } from '../types/auth.js';
import type {
  DemandStatus,
  ItemType,
  PickupTask,
  ShelterDemandRecord,
} from '../types/domain.js';
import {
  buildAuditTransactItem,
  buildIdempotencyTransactItem,
  checkIdempotency,
  computeRequestHash,
  executeIdempotentTransaction,
} from './idempotency.service.js';

export function computeDemandStatus(
  requestedQty: number,
  allocatedQty: number,
  fulfilledQty: number,
): DemandStatus {
  const committed = allocatedQty + fulfilledQty;
  if (committed > requestedQty) {
    return 'OVER_ALLOCATED';
  }
  if (requestedQty === 0) {
    return 'UNMET';
  }
  if (fulfilledQty === requestedQty) {
    return 'FULFILLED';
  }
  if (committed === requestedQty) {
    return 'ALLOCATED';
  }
  if (committed > 0) {
    return 'PARTIAL';
  }
  return 'UNMET';
}

export interface DemandWithMetrics extends ShelterDemandRecord {
  remainingDemand: number;
  overAllocatedQty: number;
}

export function withDemandMetrics(record: ShelterDemandRecord): DemandWithMetrics {
  const committed = record.allocatedQty + record.fulfilledQty;
  return {
    ...record,
    remainingDemand: Math.max(0, record.requestedQty - committed),
    overAllocatedQty: Math.max(0, committed - record.requestedQty),
  };
}

export interface AffectedPickups {
  uncollected: PickupTask[];
  collectedOrDelivered: PickupTask[];
}

export interface DemandUpdateBody {
  demand: DemandWithMetrics;
  affectedPickups: AffectedPickups;
}

export class DemandService {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tables: TableNames = TABLE_NAMES,
    private readonly shelterRepo = new ShelterRepository(client, tables.shelters),
    private readonly demandRepo = new ShelterDemandRepository(client, tables.shelterDemand),
    private readonly pickupRepo = new PickupTaskRepository(client, tables.pickupTasks),
    private readonly operationRepo = new OperationRepository(client, tables.operations),
  ) {}

  private async verifyShelterAuthorization(shelterId: string, actor: AuthenticatedUser) {
    const shelter = await this.shelterRepo.getById(shelterId);
    if (!shelter) {
      throw new AppError(`Shelter ${shelterId} not found`, 404, 'SHELTER_NOT_FOUND');
    }

    if (actor.role !== 'ADMIN' && !shelter.coordinatorIds.includes(actor.userId)) {
      throw new AppError(
        `User ${actor.userId} is not assigned to coordinate shelter ${shelterId}`,
        403,
        'FORBIDDEN',
      );
    }

    return shelter;
  }

  private groupPickupsByCollectionState(pickups: PickupTask[], itemType?: ItemType): AffectedPickups {
    const relevant = itemType ? pickups.filter((p) => p.itemType === itemType) : pickups;
    return {
      uncollected: relevant.filter((p) => p.status === 'OPEN' || p.status === 'CLAIMED'),
      collectedOrDelivered: relevant.filter(
        (p) => p.status === 'COLLECTED' || p.status === 'DELIVERED',
      ),
    };
  }

  async listShelterDemands(
    shelterId: string,
    actor?: AuthenticatedUser,
  ): Promise<DemandWithMetrics[]> {
    if (actor) {
      await this.verifyShelterAuthorization(shelterId, actor);
    } else {
      const shelter = await this.shelterRepo.getById(shelterId);
      if (!shelter) {
        throw new AppError(`Shelter ${shelterId} not found`, 404, 'SHELTER_NOT_FOUND');
      }
    }
    const records = await this.demandRepo.listByShelter(shelterId);
    return records.map(withDemandMetrics);
  }

  async upsertDemand(
    shelterId: string,
    itemType: ItemType,
    requestedQty: number,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
  ): Promise<{ statusCode: number; body: DemandUpdateBody }> {
    const shelter = await this.verifyShelterAuthorization(shelterId, actor);

    const requestHash = computeRequestHash('DEMAND_UPSERT', {
      shelterId,
      itemType,
      requestedQty,
    });
    const replay = await checkIdempotency<DemandUpdateBody>(
      this.operationRepo,
      actor.userId,
      idempotencyKey,
      requestHash,
    );
    if (replay) {
      return replay;
    }

    const existing = await this.demandRepo.getByShelterAndItem(shelterId, itemType);
    const allocatedQty = existing?.allocatedQty ?? 0;
    const fulfilledQty = existing?.fulfilledQty ?? 0;
    const status = computeDemandStatus(requestedQty, allocatedQty, fulfilledQty);
    const now = new Date().toISOString();

    const next: ShelterDemandRecord = {
      shelterId,
      itemType,
      requestedQty,
      allocatedQty,
      fulfilledQty,
      priority: shelter.priority,
      status,
      updatedAt: now,
    };

    const allPickups = await this.pickupRepo.listByShelter(shelterId);
    const affectedPickups =
      status === 'OVER_ALLOCATED'
        ? this.groupPickupsByCollectionState(allPickups, itemType)
        : { uncollected: [], collectedOrDelivered: [] };

    const body: DemandUpdateBody = {
      demand: withDemandMetrics(next),
      affectedPickups,
    };

    const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [
      existing
        ? {
            Update: {
              TableName: this.tables.shelterDemand,
              Key: { shelterId, itemType },
              UpdateExpression:
                'SET requestedQty = :req, priority = :priority, #status = :status, updatedAt = :now',
              ConditionExpression: 'allocatedQty = :expAlloc AND fulfilledQty = :expFulfilled',
              ExpressionAttributeNames: { '#status': 'status' },
              ExpressionAttributeValues: {
                ':req': requestedQty,
                ':priority': shelter.priority,
                ':status': status,
                ':now': now,
                ':expAlloc': existing.allocatedQty,
                ':expFulfilled': existing.fulfilledQty,
              },
            },
          }
        : {
            Put: {
              TableName: this.tables.shelterDemand,
              Item: next,
              ConditionExpression: 'attribute_not_exists(shelterId) AND attribute_not_exists(itemType)',
            },
          },
      buildAuditTransactItem(
        {
          entityType: 'SHELTER_DEMAND',
          entityId: `${shelterId}#${itemType}`,
          action: status === 'OVER_ALLOCATED' ? 'DEMAND_UPDATED_OVER_ALLOCATED' : 'DEMAND_UPDATED',
          actorId: actor.userId,
          actorRole: actor.role,
          ...(existing ? { beforeState: existing as unknown as Record<string, unknown> } : {}),
          afterState: next as unknown as Record<string, unknown>,
          metadata: {
            uncollectedPickupIds: affectedPickups.uncollected.map((p) => p.pickupId),
            collectedOrDeliveredPickupIds: affectedPickups.collectedOrDelivered.map(
              (p) => p.pickupId,
            ),
          },
          createdAt: now,
        },
        this.tables.operations,
      ),
    ];

    if (idempotencyKey) {
      transactItems.push(
        buildIdempotencyTransactItem(
          {
            actorId: actor.userId,
            idempotencyKey,
            requestHash,
            responseStatus: 200,
            responseBody: body,
            createdAt: now,
          },
          this.tables.operations,
        ),
      );
    }

    return executeIdempotentTransaction<DemandUpdateBody>({
      client: this.client,
      operationRepo: this.operationRepo,
      transactItems,
      actorId: actor.userId,
      idempotencyKey,
      requestHash,
      responseStatus: 200,
      responseBody: body,
      conflictMessage: 'Concurrent shelter demand update detected; please retry',
    });
  }

  async getShelterOverAllocations(
    shelterId: string,
    actor: AuthenticatedUser,
  ): Promise<{
    overAllocatedDemands: DemandWithMetrics[];
    affectedPickups: AffectedPickups;
  }> {
    await this.verifyShelterAuthorization(shelterId, actor);

    const [demands, pickups] = await Promise.all([
      this.demandRepo.listByShelter(shelterId),
      this.pickupRepo.listByShelter(shelterId),
    ]);

    const overAllocatedDemands = demands
      .filter((d) => d.status === 'OVER_ALLOCATED')
      .map(withDemandMetrics);

    const overAllocatedItemTypes = new Set(overAllocatedDemands.map((d) => d.itemType));
    const filteredPickups = pickups.filter((p) => overAllocatedItemTypes.has(p.itemType));

    return {
      overAllocatedDemands,
      affectedPickups: this.groupPickupsByCollectionState(filteredPickups),
    };
  }

  async listAllOverAllocations(region?: string): Promise<DemandWithMetrics[]> {
    const records = await this.demandRepo.listByStatus('OVER_ALLOCATED');
    if (!region) {
      return records.map(withDemandMetrics);
    }

    const shelters = await this.shelterRepo.listByRegion(region);
    const shelterIdsInRegion = new Set(shelters.map((s) => s.shelterId));
    return records
      .filter((r) => shelterIdsInRegion.has(r.shelterId))
      .map(withDemandMetrics);
  }
}
