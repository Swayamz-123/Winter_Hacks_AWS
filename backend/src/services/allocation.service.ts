import { randomUUID } from 'node:crypto';
import {
  type DynamoDBDocumentClient,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES, type TableNames } from '../config/dynamodb.js';
import { AppError } from '../middleware/notFound.middleware.js';
import { CenterRepository } from '../repositories/center.repository.js';
import { InventoryRepository } from '../repositories/inventory.repository.js';
import { OperationRepository } from '../repositories/operation.repository.js';
import { ShelterRepository } from '../repositories/shelter.repository.js';
import { ShelterDemandRepository } from '../repositories/shelterDemand.repository.js';
import type { AuthenticatedUser } from '../types/auth.js';
import { ITEM_TYPES, type ItemType, type PickupTask } from '../types/domain.js';
import { calculateHaversineKm } from '../utils/geo.js';
import type { ConfirmAllocationInput } from '../validators/allocation.validator.js';
import {
  type AllocationSuggestion,
  generateAllocationSuggestions,
} from './allocation.engine.js';
import { computeDemandStatus } from './demand.service.js';
import {
  buildAuditTransactItem,
  buildIdempotencyTransactItem,
  checkIdempotency,
  computeRequestHash,
  executeIdempotentTransaction,
} from './idempotency.service.js';

export interface ConfirmAllocationBody {
  pickup: PickupTask;
}

export class AllocationService {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tables: TableNames = TABLE_NAMES,
    private readonly centerRepo = new CenterRepository(client, tables.centers),
    private readonly shelterRepo = new ShelterRepository(client, tables.shelters),
    private readonly inventoryRepo = new InventoryRepository(client, tables.inventory),
    private readonly demandRepo = new ShelterDemandRepository(client, tables.shelterDemand),
    private readonly operationRepo = new OperationRepository(client, tables.operations),
  ) {}

  async getSuggestions(
    region = 'default',
    itemTypeFilter?: ItemType,
  ): Promise<AllocationSuggestion[]> {
    const itemTypesToQuery = itemTypeFilter ? [itemTypeFilter] : [...ITEM_TYPES];

    const [centers, shelters, unmetDemands, partialDemands, ...inventoryLists] =
      await Promise.all([
        this.centerRepo.listByRegion(region),
        this.shelterRepo.listByRegion(region),
        this.demandRepo.listByStatus('UNMET'),
        this.demandRepo.listByStatus('PARTIAL'),
        ...itemTypesToQuery.map((t) => this.inventoryRepo.listByItemType(t)),
      ]);

    const demands = [...unmetDemands, ...partialDemands];
    const inventory = inventoryLists.flat();

    return generateAllocationSuggestions({
      centers,
      shelters,
      inventory,
      demands,
      ...(itemTypeFilter ? { itemTypeFilter } : {}),
    });
  }

  async confirmAllocation(
    input: ConfirmAllocationInput,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
  ): Promise<{ statusCode: number; body: ConfirmAllocationBody }> {
    const requestHash = computeRequestHash('ALLOCATION_CONFIRM', input);
    const replay = await checkIdempotency<ConfirmAllocationBody>(
      this.operationRepo,
      actor.userId,
      idempotencyKey,
      requestHash,
    );
    if (replay) {
      return replay;
    }

    const [center, shelter, inventory, demand] = await Promise.all([
      this.centerRepo.getById(input.centerId),
      this.shelterRepo.getById(input.shelterId),
      this.inventoryRepo.getByCenterAndItem(input.centerId, input.itemType),
      this.demandRepo.getByShelterAndItem(input.shelterId, input.itemType),
    ]);

    if (!center) {
      throw new AppError(`Center ${input.centerId} not found`, 404, 'CENTER_NOT_FOUND');
    }
    if (!shelter) {
      throw new AppError(`Shelter ${input.shelterId} not found`, 404, 'SHELTER_NOT_FOUND');
    }
    if (!inventory || inventory.availableQty < input.quantity) {
      throw new AppError(
        `Insufficient available ${input.itemType} at center ${input.centerId}`,
        409,
        'INSUFFICIENT_INVENTORY',
      );
    }
    if (!demand) {
      throw new AppError(
        `No demand registered for ${input.itemType} at shelter ${input.shelterId}`,
        404,
        'DEMAND_NOT_FOUND',
      );
    }

    const remainingDemand = demand.requestedQty - (demand.allocatedQty + demand.fulfilledQty);
    if (remainingDemand < input.quantity) {
      throw new AppError(
        `Allocation quantity ${input.quantity} exceeds remaining demand ${Math.max(0, remainingDemand)}`,
        409,
        'EXCEEDS_DEMAND',
      );
    }

    const now = new Date().toISOString();
    const pickupId = randomUUID();
    const distanceKm = calculateHaversineKm(
      center.latitude,
      center.longitude,
      shelter.latitude,
      shelter.longitude,
    );

    const pickup: PickupTask = {
      pickupId,
      region: shelter.region,
      centerId: center.centerId,
      shelterId: shelter.shelterId,
      itemType: input.itemType,
      quantity: input.quantity,
      status: 'OPEN',
      statusCreatedAt: `OPEN#${now}#${pickupId}`,
      distanceKm,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };

    const nextAllocatedQty = demand.allocatedQty + input.quantity;
    const nextDemandStatus = computeDemandStatus(
      demand.requestedQty,
      nextAllocatedQty,
      demand.fulfilledQty,
    );

    const responseBody: ConfirmAllocationBody = { pickup };

    const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [
      {
        Update: {
          TableName: this.tables.inventory,
          Key: { centerId: input.centerId, itemType: input.itemType },
          UpdateExpression:
            'SET availableQty = availableQty - :qty, reservedQty = reservedQty + :qty, version = version + :one, updatedAt = :now',
          ConditionExpression: 'availableQty >= :qty AND version = :expectedInvVersion',
          ExpressionAttributeValues: {
            ':qty': input.quantity,
            ':one': 1,
            ':now': now,
            ':expectedInvVersion': inventory.version,
          },
        },
      },
      {
        Update: {
          TableName: this.tables.shelterDemand,
          Key: { shelterId: input.shelterId, itemType: input.itemType },
          UpdateExpression:
            'SET allocatedQty = allocatedQty + :qty, #status = :newStatus, updatedAt = :now',
          ConditionExpression:
            'allocatedQty = :expAlloc AND fulfilledQty = :expFulfilled AND requestedQty = :expReq',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':qty': input.quantity,
            ':newStatus': nextDemandStatus,
            ':now': now,
            ':expAlloc': demand.allocatedQty,
            ':expFulfilled': demand.fulfilledQty,
            ':expReq': demand.requestedQty,
          },
        },
      },
      {
        Put: {
          TableName: this.tables.pickupTasks,
          Item: pickup,
          ConditionExpression: 'attribute_not_exists(pickupId)',
        },
      },
      buildAuditTransactItem(
        {
          entityType: 'PICKUP',
          entityId: pickupId,
          action: 'ALLOCATION_CONFIRMED',
          actorId: actor.userId,
          actorRole: actor.role,
          afterState: pickup as unknown as Record<string, unknown>,
          metadata: {
            centerId: input.centerId,
            shelterId: input.shelterId,
            itemType: input.itemType,
            quantity: input.quantity,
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
            responseStatus: 201,
            responseBody,
            createdAt: now,
          },
          this.tables.operations,
        ),
      );
    }

    return executeIdempotentTransaction<ConfirmAllocationBody>({
      client: this.client,
      operationRepo: this.operationRepo,
      transactItems,
      actorId: actor.userId,
      idempotencyKey,
      requestHash,
      responseStatus: 201,
      responseBody,
      conflictMessage: 'Allocation confirmation conflicted with concurrent stock or demand update',
    });
  }
}
