import { randomUUID } from 'node:crypto';
import {
  type DynamoDBDocumentClient,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES, type TableNames } from '../config/dynamodb.js';
import { AppError } from '../middleware/notFound.middleware.js';
import { CenterRepository } from '../repositories/center.repository.js';
import { OperationRepository } from '../repositories/operation.repository.js';
import { PickupTaskRepository } from '../repositories/pickupTask.repository.js';
import { ShelterRepository } from '../repositories/shelter.repository.js';
import { ShelterDemandRepository } from '../repositories/shelterDemand.repository.js';
import type { AuthenticatedUser } from '../types/auth.js';
import { type ItemType, type PickupTask } from '../types/domain.js';
import { calculateHaversineKm } from '../utils/geo.js';
import type { ApproveReallocationInput } from '../validators/allocation.validator.js';
import { computeDemandStatus } from './demand.service.js';
import {
  buildAuditTransactItem,
  buildIdempotencyTransactItem,
  checkIdempotency,
  computeRequestHash,
  executeIdempotentTransaction,
} from './idempotency.service.js';
import {
  generateReallocationRecommendations,
  type ReallocationRecommendation,
} from './reallocation.engine.js';

export interface ReallocationExecutionBody {
  sourcePickup: PickupTask;
  reallocatedPickup: PickupTask;
  reallocatedQty: number;
  mode: 'FULL_REASSIGN' | 'SPLIT_OPEN_PICKUP';
}

export class ReallocationService {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tables: TableNames = TABLE_NAMES,
    private readonly centerRepo = new CenterRepository(client, tables.centers),
    private readonly shelterRepo = new ShelterRepository(client, tables.shelters),
    private readonly demandRepo = new ShelterDemandRepository(client, tables.shelterDemand),
    private readonly pickupRepo = new PickupTaskRepository(client, tables.pickupTasks),
    private readonly operationRepo = new OperationRepository(client, tables.operations),
  ) {}

  async getRecommendations(
    region = 'default',
    itemTypeFilter?: ItemType,
  ): Promise<ReallocationRecommendation[]> {
    const [centers, shelters, overAllocDemands, unmetDemands, partialDemands] = await Promise.all([
      this.centerRepo.listByRegion(region),
      this.shelterRepo.listByRegion(region),
      this.demandRepo.listByStatus('OVER_ALLOCATED'),
      this.demandRepo.listByStatus('UNMET'),
      this.demandRepo.listByStatus('PARTIAL'),
    ]);

    const shelterIdsInRegion = new Set(shelters.map((s) => s.shelterId));
    const relevantOverAlloc = overAllocDemands.filter((d) => shelterIdsInRegion.has(d.shelterId));
    const sourceShelterIds = [...new Set(relevantOverAlloc.map((d) => d.shelterId))];

    const pickupLists = await Promise.all(
      sourceShelterIds.map((sid) => this.pickupRepo.listByShelter(sid)),
    );

    const demands = [...relevantOverAlloc, ...unmetDemands, ...partialDemands].filter((d) =>
      shelterIdsInRegion.has(d.shelterId),
    );

    return generateReallocationRecommendations({
      centers,
      shelters,
      demands,
      pickups: pickupLists.flat(),
      ...(itemTypeFilter ? { itemTypeFilter } : {}),
    });
  }

  async approveReallocation(
    input: ApproveReallocationInput,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
  ): Promise<{ statusCode: number; body: ReallocationExecutionBody }> {
    const requestHash = computeRequestHash('REALLOCATION_APPROVE', input);
    const replay = await checkIdempotency<ReallocationExecutionBody>(
      this.operationRepo,
      actor.userId,
      idempotencyKey,
      requestHash,
    );
    if (replay) {
      return replay;
    }

    const pickup = await this.pickupRepo.getById(input.pickupId);
    if (!pickup) {
      throw new AppError(`Pickup ${input.pickupId} not found`, 404, 'PICKUP_NOT_FOUND');
    }

    if (pickup.status !== 'OPEN' && pickup.status !== 'CLAIMED') {
      throw new AppError(
        `Cannot reallocate pickup ${input.pickupId} in status ${pickup.status}; collected or finalized bundles are protected`,
        409,
        'CANNOT_REALLOCATE_PICKUP',
      );
    }

    if (pickup.shelterId === input.targetShelterId) {
      throw new AppError(
        'Target shelter must differ from source shelter',
        400,
        'SAME_SHELTER_REALLOCATION',
      );
    }

    if (input.quantity > pickup.quantity) {
      throw new AppError(
        `Requested reallocation quantity (${input.quantity}) exceeds pickup quantity (${pickup.quantity})`,
        409,
        'EXCEEDS_PICKUP_QUANTITY',
      );
    }

    const isSplit = input.quantity < pickup.quantity;
    if (isSplit && pickup.status !== 'OPEN') {
      throw new AppError(
        'Claimed pickups cannot be partially split; approve full reassignment or cancel first',
        409,
        'CANNOT_SPLIT_CLAIMED_PICKUP',
      );
    }

    const [center, sourceDemand, targetShelter, targetDemand] = await Promise.all([
      this.centerRepo.getById(pickup.centerId),
      this.demandRepo.getByShelterAndItem(pickup.shelterId, pickup.itemType),
      this.shelterRepo.getById(input.targetShelterId),
      this.demandRepo.getByShelterAndItem(input.targetShelterId, pickup.itemType),
    ]);

    if (!center) {
      throw new AppError(`Center ${pickup.centerId} not found`, 404, 'CENTER_NOT_FOUND');
    }
    if (!sourceDemand || sourceDemand.allocatedQty < input.quantity) {
      throw new AppError(
        `Source shelter ${pickup.shelterId} has insufficient allocated demand`,
        409,
        'INVALID_SOURCE_DEMAND',
      );
    }

    const sourceExcess =
      sourceDemand.allocatedQty + sourceDemand.fulfilledQty - sourceDemand.requestedQty;
    if (sourceExcess < input.quantity) {
      throw new AppError(
        `Reallocation quantity (${input.quantity}) exceeds source excess allocation (${Math.max(0, sourceExcess)})`,
        409,
        'EXCEEDS_SOURCE_EXCESS',
      );
    }

    if (!targetShelter) {
      throw new AppError(
        `Target shelter ${input.targetShelterId} not found`,
        404,
        'SHELTER_NOT_FOUND',
      );
    }
    if (!targetDemand) {
      throw new AppError(
        `Target shelter ${input.targetShelterId} has no registered demand for ${pickup.itemType}`,
        404,
        'TARGET_DEMAND_NOT_FOUND',
      );
    }

    const targetRemaining =
      targetDemand.requestedQty - (targetDemand.allocatedQty + targetDemand.fulfilledQty);
    if (targetRemaining < input.quantity) {
      throw new AppError(
        `Target shelter ${input.targetShelterId} remaining demand (${Math.max(0, targetRemaining)}) is less than ${input.quantity}`,
        409,
        'EXCEEDS_TARGET_DEMAND',
      );
    }

    const now = new Date().toISOString();
    const newDistanceKm = calculateHaversineKm(
      center.latitude,
      center.longitude,
      targetShelter.latitude,
      targetShelter.longitude,
    );

    const sourceNextStatus = computeDemandStatus(
      sourceDemand.requestedQty,
      sourceDemand.allocatedQty - input.quantity,
      sourceDemand.fulfilledQty,
    );
    const targetNextStatus = computeDemandStatus(
      targetDemand.requestedQty,
      targetDemand.allocatedQty + input.quantity,
      targetDemand.fulfilledQty,
    );

    const mode = isSplit ? 'SPLIT_OPEN_PICKUP' : 'FULL_REASSIGN';

    let sourcePickupResult: PickupTask;
    let reallocatedPickupResult: PickupTask;
    const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [];

    if (!isSplit) {
      sourcePickupResult = {
        ...pickup,
        shelterId: input.targetShelterId,
        region: targetShelter.region,
        distanceKm: newDistanceKm,
        updatedAt: now,
        version: pickup.version + 1,
      };
      reallocatedPickupResult = sourcePickupResult;

      transactItems.push({
        Update: {
          TableName: this.tables.pickupTasks,
          Key: { pickupId: pickup.pickupId },
          UpdateExpression:
            'SET shelterId = :targetShelterId, #region = :targetRegion, distanceKm = :newDist, updatedAt = :now, version = version + :one',
          ConditionExpression:
            '(#status = :open OR #status = :claimed) AND shelterId = :oldShelterId AND quantity = :qty AND version = :expectedVersion',
          ExpressionAttributeNames: {
            '#status': 'status',
            '#region': 'region',
          },
          ExpressionAttributeValues: {
            ':targetShelterId': input.targetShelterId,
            ':targetRegion': targetShelter.region,
            ':newDist': newDistanceKm,
            ':now': now,
            ':one': 1,
            ':open': 'OPEN',
            ':claimed': 'CLAIMED',
            ':oldShelterId': pickup.shelterId,
            ':qty': pickup.quantity,
            ':expectedVersion': pickup.version,
          },
        },
      });
    } else {
      const splitPickupId = randomUUID();
      sourcePickupResult = {
        ...pickup,
        quantity: pickup.quantity - input.quantity,
        updatedAt: now,
        version: pickup.version + 1,
      };
      reallocatedPickupResult = {
        pickupId: splitPickupId,
        region: targetShelter.region,
        centerId: pickup.centerId,
        shelterId: input.targetShelterId,
        itemType: pickup.itemType,
        quantity: input.quantity,
        status: 'OPEN',
        statusCreatedAt: `OPEN#${now}#${splitPickupId}`,
        distanceKm: newDistanceKm,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };

      transactItems.push(
        {
          Update: {
            TableName: this.tables.pickupTasks,
            Key: { pickupId: pickup.pickupId },
            UpdateExpression:
              'SET quantity = quantity - :qty, updatedAt = :now, version = version + :one',
            ConditionExpression:
              '#status = :open AND shelterId = :oldShelterId AND quantity > :qty AND version = :expectedVersion',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':qty': input.quantity,
              ':now': now,
              ':one': 1,
              ':open': 'OPEN',
              ':oldShelterId': pickup.shelterId,
              ':expectedVersion': pickup.version,
            },
          },
        },
        {
          Put: {
            TableName: this.tables.pickupTasks,
            Item: reallocatedPickupResult,
            ConditionExpression: 'attribute_not_exists(pickupId)',
          },
        },
      );
    }

    transactItems.push(
      {
        Update: {
          TableName: this.tables.shelterDemand,
          Key: { shelterId: pickup.shelterId, itemType: pickup.itemType },
          UpdateExpression:
            'SET allocatedQty = allocatedQty - :qty, #status = :sourceNextStatus, updatedAt = :now',
          ConditionExpression:
            'allocatedQty >= :qty AND allocatedQty = :expAlloc AND fulfilledQty = :expFulfilled AND requestedQty = :expReq',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':qty': input.quantity,
            ':sourceNextStatus': sourceNextStatus,
            ':now': now,
            ':expAlloc': sourceDemand.allocatedQty,
            ':expFulfilled': sourceDemand.fulfilledQty,
            ':expReq': sourceDemand.requestedQty,
          },
        },
      },
      {
        Update: {
          TableName: this.tables.shelterDemand,
          Key: { shelterId: input.targetShelterId, itemType: pickup.itemType },
          UpdateExpression:
            'SET allocatedQty = allocatedQty + :qty, #status = :targetNextStatus, updatedAt = :now',
          ConditionExpression:
            'allocatedQty = :expAlloc AND fulfilledQty = :expFulfilled AND requestedQty = :expReq',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':qty': input.quantity,
            ':targetNextStatus': targetNextStatus,
            ':now': now,
            ':expAlloc': targetDemand.allocatedQty,
            ':expFulfilled': targetDemand.fulfilledQty,
            ':expReq': targetDemand.requestedQty,
          },
        },
      },
      buildAuditTransactItem(
        {
          entityType: 'PICKUP',
          entityId: pickup.pickupId,
          action: 'REALLOCATION_APPROVED',
          actorId: actor.userId,
          actorRole: actor.role,
          beforeState: {
            shelterId: pickup.shelterId,
            quantity: pickup.quantity,
            status: pickup.status,
          },
          afterState: {
            mode,
            targetShelterId: input.targetShelterId,
            reallocatedPickupId: reallocatedPickupResult.pickupId,
            reallocatedQty: input.quantity,
          },
          createdAt: now,
        },
        this.tables.operations,
      ),
    );

    const responseBody: ReallocationExecutionBody = {
      sourcePickup: sourcePickupResult,
      reallocatedPickup: reallocatedPickupResult,
      reallocatedQty: input.quantity,
      mode,
    };

    if (idempotencyKey) {
      transactItems.push(
        buildIdempotencyTransactItem(
          {
            actorId: actor.userId,
            idempotencyKey,
            requestHash,
            responseStatus: 200,
            responseBody,
            createdAt: now,
          },
          this.tables.operations,
        ),
      );
    }

    return executeIdempotentTransaction<ReallocationExecutionBody>({
      client: this.client,
      operationRepo: this.operationRepo,
      transactItems,
      actorId: actor.userId,
      idempotencyKey,
      requestHash,
      responseStatus: 200,
      responseBody,
      conflictMessage: 'Reallocation conflicted with concurrent pickup or demand update',
    });
  }
}
