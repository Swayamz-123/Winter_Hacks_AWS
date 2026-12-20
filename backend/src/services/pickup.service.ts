import {
  type DynamoDBDocumentClient,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES, type TableNames } from '../config/dynamodb.js';
import { AppError } from '../middleware/notFound.middleware.js';
import { CenterRepository } from '../repositories/center.repository.js';
import { InventoryRepository } from '../repositories/inventory.repository.js';
import { OperationRepository } from '../repositories/operation.repository.js';
import { PickupTaskRepository } from '../repositories/pickupTask.repository.js';
import { ShelterRepository } from '../repositories/shelter.repository.js';
import { ShelterDemandRepository } from '../repositories/shelterDemand.repository.js';
import type { AuthenticatedUser } from '../types/auth.js';
import type { Center, PickupTask, Shelter } from '../types/domain.js';
import { calculateHaversineKm } from '../utils/geo.js';
import type { OpenPickupsQuery } from '../validators/pickup.validator.js';
import { computeDemandStatus } from './demand.service.js';
import {
  buildAuditTransactItem,
  buildIdempotencyTransactItem,
  checkIdempotency,
  computeRequestHash,
  executeIdempotentTransaction,
} from './idempotency.service.js';

export interface EnrichedPickupTask extends PickupTask {
  center?: Pick<Center, 'centerId' | 'name' | 'address' | 'latitude' | 'longitude'>;
  shelter?: Pick<Shelter, 'shelterId' | 'name' | 'address' | 'latitude' | 'longitude' | 'priority'>;
  volunteerDistanceKm?: number;
  centerAvailableQty?: number;
}

export interface PickupMutationBody {
  pickup: PickupTask;
}

export class PickupService {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tables: TableNames = TABLE_NAMES,
    private readonly pickupRepo = new PickupTaskRepository(client, tables.pickupTasks),
    private readonly centerRepo = new CenterRepository(client, tables.centers),
    private readonly shelterRepo = new ShelterRepository(client, tables.shelters),
    private readonly inventoryRepo = new InventoryRepository(client, tables.inventory),
    private readonly demandRepo = new ShelterDemandRepository(client, tables.shelterDemand),
    private readonly operationRepo = new OperationRepository(client, tables.operations),
  ) {}

  private async enrichPickups(
    pickups: PickupTask[],
    volunteerCoords?: { lat: number; lng: number },
    includeInventory = false,
  ): Promise<EnrichedPickupTask[]> {
    const uniqueCenterIds = [...new Set(pickups.map((p) => p.centerId))];
    const uniqueShelterIds = [...new Set(pickups.map((p) => p.shelterId))];

    const [centers, shelters, inventories] = await Promise.all([
      Promise.all(uniqueCenterIds.map((id) => this.centerRepo.getById(id))),
      Promise.all(uniqueShelterIds.map((id) => this.shelterRepo.getById(id))),
      includeInventory
        ? Promise.all(uniqueCenterIds.map((id) => this.inventoryRepo.listByCenter(id)))
        : Promise.resolve([]),
    ]);

    const centerMap = new Map(centers.filter(Boolean).map((c) => [c!.centerId, c!]));
    const shelterMap = new Map(shelters.filter(Boolean).map((s) => [s!.shelterId, s!]));
    const invMap = new Map(
      inventories.flat().map((inv) => [`${inv.centerId}#${inv.itemType}`, inv.availableQty]),
    );

    return pickups.map((pickup) => {
      const center = centerMap.get(pickup.centerId);
      const shelter = shelterMap.get(pickup.shelterId);
      const volunteerDistanceKm =
        volunteerCoords && center
          ? calculateHaversineKm(
              volunteerCoords.lat,
              volunteerCoords.lng,
              center.latitude,
              center.longitude,
            )
          : undefined;
      const centerAvailableQty = includeInventory
        ? invMap.get(`${pickup.centerId}#${pickup.itemType}`)
        : undefined;

      return {
        ...pickup,
        ...(center
          ? {
              center: {
                centerId: center.centerId,
                name: center.name,
                address: center.address,
                latitude: center.latitude,
                longitude: center.longitude,
              },
            }
          : {}),
        ...(shelter
          ? {
              shelter: {
                shelterId: shelter.shelterId,
                name: shelter.name,
                address: shelter.address,
                latitude: shelter.latitude,
                longitude: shelter.longitude,
                priority: shelter.priority,
              },
            }
          : {}),
        ...(volunteerDistanceKm !== undefined ? { volunteerDistanceKm } : {}),
        ...(centerAvailableQty !== undefined ? { centerAvailableQty } : {}),
      };
    });
  }

  async listOpenPickups(query: OpenPickupsQuery): Promise<EnrichedPickupTask[]> {
    const region = query.region ?? 'default';
    const openPickups = await this.pickupRepo.listOpenByRegion(region);

    const filteredByType = query.itemType
      ? openPickups.filter((p) => p.itemType === query.itemType)
      : openPickups;

    const hasVolunteerCoords =
      typeof query.lat === 'number' && typeof query.lng === 'number';

    const enriched = await this.enrichPickups(
      filteredByType,
      hasVolunteerCoords ? { lat: query.lat!, lng: query.lng! } : undefined,
      true,
    );

    const filteredByDistance =
      typeof query.maxDistanceKm === 'number' && hasVolunteerCoords
        ? enriched.filter(
            (p) =>
              p.volunteerDistanceKm !== undefined &&
              p.volunteerDistanceKm <= query.maxDistanceKm!,
          )
        : enriched;

    const sortBy = query.sortBy ?? (hasVolunteerCoords ? 'distance' : 'urgency');
    filteredByDistance.sort((a, b) => {
      if (sortBy === 'urgency') {
        const pDiff = (a.shelter?.priority ?? 5) - (b.shelter?.priority ?? 5);
        if (pDiff !== 0) return pDiff;
      } else if (sortBy === 'availability') {
        const qDiff = b.quantity - a.quantity;
        if (qDiff !== 0) return qDiff;
      }

      const distA = a.volunteerDistanceKm ?? a.distanceKm;
      const distB = b.volunteerDistanceKm ?? b.distanceKm;
      if (distA !== distB) return distA - distB;
      return (a.shelter?.priority ?? 5) - (b.shelter?.priority ?? 5);
    });

    return filteredByDistance;
  }

  async listVolunteerAssignments(volunteerId: string): Promise<EnrichedPickupTask[]> {
    const assignments = await this.pickupRepo.listByVolunteer(volunteerId);
    return this.enrichPickups(assignments);
  }

  async listCenterPickups(
    centerId: string,
    actor: AuthenticatedUser,
  ): Promise<EnrichedPickupTask[]> {
    const center = await this.centerRepo.getById(centerId);
    if (!center) {
      throw new AppError(`Center ${centerId} not found`, 404, 'CENTER_NOT_FOUND');
    }
    if (actor.role !== 'ADMIN' && !center.managerIds.includes(actor.userId)) {
      throw new AppError(
        `User ${actor.userId} is not assigned to manage center ${centerId}`,
        403,
        'FORBIDDEN',
      );
    }
    const pickups = await this.pickupRepo.listByCenter(centerId);
    return this.enrichPickups(pickups);
  }

  async getPickup(pickupId: string, actor?: AuthenticatedUser): Promise<PickupTask> {
    const pickup = await this.pickupRepo.getById(pickupId);
    if (!pickup) {
      throw new AppError(`Pickup ${pickupId} not found`, 404, 'PICKUP_NOT_FOUND');
    }

    if (actor && actor.role !== 'ADMIN') {
      if (actor.role === 'VOLUNTEER') {
        if (pickup.status !== 'OPEN' && pickup.volunteerId !== actor.userId) {
          throw new AppError(
            `Pickup ${pickupId} is not accessible to volunteer ${actor.userId}`,
            403,
            'FORBIDDEN',
          );
        }
      } else if (actor.role === 'CENTER_MANAGER') {
        const center = await this.centerRepo.getById(pickup.centerId);
        if (!center || !center.managerIds.includes(actor.userId)) {
          throw new AppError(
            `User ${actor.userId} is not assigned to center ${pickup.centerId}`,
            403,
            'FORBIDDEN',
          );
        }
      } else if (actor.role === 'SHELTER_COORDINATOR') {
        const shelter = await this.shelterRepo.getById(pickup.shelterId);
        if (!shelter || !shelter.coordinatorIds.includes(actor.userId)) {
          throw new AppError(
            `User ${actor.userId} is not assigned to shelter ${pickup.shelterId}`,
            403,
            'FORBIDDEN',
          );
        }
      }
    }

    return pickup;
  }

  async claimPickup(
    pickupId: string,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
  ): Promise<{ statusCode: number; body: PickupMutationBody }> {
    const requestHash = computeRequestHash('PICKUP_CLAIM', { pickupId });
    const replay = await checkIdempotency<PickupMutationBody>(
      this.operationRepo,
      actor.userId,
      idempotencyKey,
      requestHash,
    );
    if (replay) {
      return replay;
    }

    const pickup = await this.getPickup(pickupId);
    if (pickup.status !== 'OPEN' || pickup.volunteerId) {
      throw new AppError(
        `Pickup ${pickupId} cannot be claimed (current status: ${pickup.status})`,
        409,
        'PICKUP_ALREADY_CLAIMED',
      );
    }

    const now = new Date().toISOString();
    const newStatusCreatedAt = `CLAIMED#${pickup.createdAt}#${pickup.pickupId}`;
    const nextPickup: PickupTask = {
      ...pickup,
      status: 'CLAIMED',
      volunteerId: actor.userId,
      statusCreatedAt: newStatusCreatedAt,
      claimedAt: now,
      updatedAt: now,
      version: pickup.version + 1,
    };

    const body: PickupMutationBody = { pickup: nextPickup };
    const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [
      {
        Update: {
          TableName: this.tables.pickupTasks,
          Key: { pickupId },
          UpdateExpression:
            'SET #status = :claimed, volunteerId = :volunteerId, statusCreatedAt = :newSk, claimedAt = :now, updatedAt = :now, version = version + :one',
          ConditionExpression: '#status = :open AND attribute_not_exists(volunteerId)',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':claimed': 'CLAIMED',
            ':open': 'OPEN',
            ':volunteerId': actor.userId,
            ':newSk': newStatusCreatedAt,
            ':now': now,
            ':one': 1,
          },
        },
      },
      buildAuditTransactItem(
        {
          entityType: 'PICKUP',
          entityId: pickupId,
          action: 'PICKUP_CLAIMED',
          actorId: actor.userId,
          actorRole: actor.role,
          beforeState: { status: pickup.status },
          afterState: { status: 'CLAIMED', volunteerId: actor.userId },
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

    return executeIdempotentTransaction<PickupMutationBody>({
      client: this.client,
      operationRepo: this.operationRepo,
      transactItems,
      actorId: actor.userId,
      idempotencyKey,
      requestHash,
      responseStatus: 200,
      responseBody: body,
      conflictMessage: `Pickup ${pickupId} was already claimed by another volunteer`,
    });
  }

  async collectPickup(
    pickupId: string,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
  ): Promise<{ statusCode: number; body: PickupMutationBody }> {
    const requestHash = computeRequestHash('PICKUP_COLLECT', { pickupId });
    const replay = await checkIdempotency<PickupMutationBody>(
      this.operationRepo,
      actor.userId,
      idempotencyKey,
      requestHash,
    );
    if (replay) {
      return replay;
    }

    const pickup = await this.getPickup(pickupId);
    if (pickup.status !== 'CLAIMED') {
      throw new AppError(
        `Pickup ${pickupId} must be CLAIMED before collection (current status: ${pickup.status})`,
        409,
        'INVALID_PICKUP_STATE',
      );
    }
    if (pickup.volunteerId !== actor.userId) {
      throw new AppError(
        `Only the assigned volunteer can collect pickup ${pickupId}`,
        403,
        'FORBIDDEN',
      );
    }

    const inventory = await this.inventoryRepo.getByCenterAndItem(
      pickup.centerId,
      pickup.itemType,
    );
    if (!inventory || inventory.reservedQty < pickup.quantity) {
      throw new AppError(
        `Insufficient reserved inventory for pickup ${pickupId}`,
        409,
        'INSUFFICIENT_RESERVED_INVENTORY',
      );
    }

    const now = new Date().toISOString();
    const newStatusCreatedAt = `COLLECTED#${pickup.createdAt}#${pickup.pickupId}`;
    const nextPickup: PickupTask = {
      ...pickup,
      status: 'COLLECTED',
      statusCreatedAt: newStatusCreatedAt,
      collectedAt: now,
      updatedAt: now,
      version: pickup.version + 1,
    };

    const body: PickupMutationBody = { pickup: nextPickup };
    const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [
      {
        Update: {
          TableName: this.tables.pickupTasks,
          Key: { pickupId },
          UpdateExpression:
            'SET #status = :collected, statusCreatedAt = :newSk, collectedAt = :now, updatedAt = :now, version = version + :one',
          ConditionExpression:
            '#status = :claimed AND volunteerId = :volunteerId AND version = :expectedVersion',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':collected': 'COLLECTED',
            ':claimed': 'CLAIMED',
            ':volunteerId': actor.userId,
            ':newSk': newStatusCreatedAt,
            ':now': now,
            ':one': 1,
            ':expectedVersion': pickup.version,
          },
        },
      },
      {
        Update: {
          TableName: this.tables.inventory,
          Key: { centerId: pickup.centerId, itemType: pickup.itemType },
          UpdateExpression:
            'SET reservedQty = reservedQty - :qty, inTransitQty = inTransitQty + :qty, version = version + :one, updatedAt = :now',
          ConditionExpression: 'reservedQty >= :qty AND version = :expectedInvVersion',
          ExpressionAttributeValues: {
            ':qty': pickup.quantity,
            ':one': 1,
            ':now': now,
            ':expectedInvVersion': inventory.version,
          },
        },
      },
      buildAuditTransactItem(
        {
          entityType: 'PICKUP',
          entityId: pickupId,
          action: 'PICKUP_COLLECTED',
          actorId: actor.userId,
          actorRole: actor.role,
          beforeState: { status: pickup.status },
          afterState: { status: 'COLLECTED', quantity: pickup.quantity },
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

    return executeIdempotentTransaction<PickupMutationBody>({
      client: this.client,
      operationRepo: this.operationRepo,
      transactItems,
      actorId: actor.userId,
      idempotencyKey,
      requestHash,
      responseStatus: 200,
      responseBody: body,
      conflictMessage: `Collection failed due to concurrent state change on ${pickupId}`,
    });
  }

  async deliverPickup(
    pickupId: string,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
  ): Promise<{ statusCode: number; body: PickupMutationBody }> {
    const requestHash = computeRequestHash('PICKUP_DELIVER', { pickupId });
    const replay = await checkIdempotency<PickupMutationBody>(
      this.operationRepo,
      actor.userId,
      idempotencyKey,
      requestHash,
    );
    if (replay) {
      return replay;
    }

    const pickup = await this.getPickup(pickupId);
    if (pickup.status !== 'COLLECTED') {
      throw new AppError(
        `Pickup ${pickupId} must be COLLECTED before delivery (current status: ${pickup.status})`,
        409,
        'INVALID_PICKUP_STATE',
      );
    }
    if (pickup.volunteerId !== actor.userId) {
      throw new AppError(
        `Only the assigned volunteer can deliver pickup ${pickupId}`,
        403,
        'FORBIDDEN',
      );
    }

    const [inventory, demand] = await Promise.all([
      this.inventoryRepo.getByCenterAndItem(pickup.centerId, pickup.itemType),
      this.demandRepo.getByShelterAndItem(pickup.shelterId, pickup.itemType),
    ]);

    if (!inventory || inventory.inTransitQty < pickup.quantity) {
      throw new AppError(
        `Insufficient in-transit inventory for pickup ${pickupId}`,
        409,
        'INSUFFICIENT_IN_TRANSIT_INVENTORY',
      );
    }
    if (!demand || demand.allocatedQty < pickup.quantity) {
      throw new AppError(
        `Invalid allocated demand state for shelter ${pickup.shelterId}`,
        409,
        'INVALID_DEMAND_STATE',
      );
    }

    const now = new Date().toISOString();
    const newStatusCreatedAt = `DELIVERED#${pickup.createdAt}#${pickup.pickupId}`;
    const nextPickup: PickupTask = {
      ...pickup,
      status: 'DELIVERED',
      statusCreatedAt: newStatusCreatedAt,
      deliveredAt: now,
      updatedAt: now,
      version: pickup.version + 1,
    };

    const nextAllocated = demand.allocatedQty - pickup.quantity;
    const nextFulfilled = demand.fulfilledQty + pickup.quantity;
    const nextDemandStatus = computeDemandStatus(
      demand.requestedQty,
      nextAllocated,
      nextFulfilled,
    );

    const body: PickupMutationBody = { pickup: nextPickup };
    const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [
      {
        Update: {
          TableName: this.tables.pickupTasks,
          Key: { pickupId },
          UpdateExpression:
            'SET #status = :delivered, statusCreatedAt = :newSk, deliveredAt = :now, updatedAt = :now, version = version + :one',
          ConditionExpression:
            '#status = :collected AND volunteerId = :volunteerId AND version = :expectedVersion',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':delivered': 'DELIVERED',
            ':collected': 'COLLECTED',
            ':volunteerId': actor.userId,
            ':newSk': newStatusCreatedAt,
            ':now': now,
            ':one': 1,
            ':expectedVersion': pickup.version,
          },
        },
      },
      {
        Update: {
          TableName: this.tables.inventory,
          Key: { centerId: pickup.centerId, itemType: pickup.itemType },
          UpdateExpression:
            'SET inTransitQty = inTransitQty - :qty, distributedQty = distributedQty + :qty, version = version + :one, updatedAt = :now',
          ConditionExpression: 'inTransitQty >= :qty AND version = :expectedInvVersion',
          ExpressionAttributeValues: {
            ':qty': pickup.quantity,
            ':one': 1,
            ':now': now,
            ':expectedInvVersion': inventory.version,
          },
        },
      },
      {
        Update: {
          TableName: this.tables.shelterDemand,
          Key: { shelterId: pickup.shelterId, itemType: pickup.itemType },
          UpdateExpression:
            'SET allocatedQty = allocatedQty - :qty, fulfilledQty = fulfilledQty + :qty, #status = :newDemandStatus, updatedAt = :now',
          ConditionExpression:
            'allocatedQty >= :qty AND allocatedQty = :expAlloc AND fulfilledQty = :expFulfilled AND requestedQty = :expReq',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':qty': pickup.quantity,
            ':newDemandStatus': nextDemandStatus,
            ':now': now,
            ':expAlloc': demand.allocatedQty,
            ':expFulfilled': demand.fulfilledQty,
            ':expReq': demand.requestedQty,
          },
        },
      },
      buildAuditTransactItem(
        {
          entityType: 'PICKUP',
          entityId: pickupId,
          action: 'PICKUP_DELIVERED',
          actorId: actor.userId,
          actorRole: actor.role,
          beforeState: { status: pickup.status },
          afterState: { status: 'DELIVERED', quantity: pickup.quantity },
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

    return executeIdempotentTransaction<PickupMutationBody>({
      client: this.client,
      operationRepo: this.operationRepo,
      transactItems,
      actorId: actor.userId,
      idempotencyKey,
      requestHash,
      responseStatus: 200,
      responseBody: body,
      conflictMessage: `Delivery failed due to concurrent state change on ${pickupId}`,
    });
  }

  async cancelPickup(
    pickupId: string,
    reason: string | undefined,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
  ): Promise<{ statusCode: number; body: PickupMutationBody }> {
    const requestHash = computeRequestHash('PICKUP_CANCEL', { pickupId, reason });
    const replay = await checkIdempotency<PickupMutationBody>(
      this.operationRepo,
      actor.userId,
      idempotencyKey,
      requestHash,
    );
    if (replay) {
      return replay;
    }

    const pickup = await this.getPickup(pickupId);
    if (pickup.status !== 'OPEN' && pickup.status !== 'CLAIMED') {
      throw new AppError(
        `Cannot cancel pickup ${pickupId} in status ${pickup.status}; already collected or finalized inventory cannot be silently released`,
        409,
        'CANNOT_CANCEL_COLLECTED_PICKUP',
      );
    }

    const [inventory, demand] = await Promise.all([
      this.inventoryRepo.getByCenterAndItem(pickup.centerId, pickup.itemType),
      this.demandRepo.getByShelterAndItem(pickup.shelterId, pickup.itemType),
    ]);

    if (!inventory || inventory.reservedQty < pickup.quantity) {
      throw new AppError(
        `Insufficient reserved inventory to release for pickup ${pickupId}`,
        409,
        'INSUFFICIENT_RESERVED_INVENTORY',
      );
    }
    if (!demand || demand.allocatedQty < pickup.quantity) {
      throw new AppError(
        `Invalid allocated demand state for shelter ${pickup.shelterId}`,
        409,
        'INVALID_DEMAND_STATE',
      );
    }

    const now = new Date().toISOString();
    const newStatusCreatedAt = `CANCELLED#${pickup.createdAt}#${pickup.pickupId}`;
    const nextPickup: PickupTask = {
      ...pickup,
      status: 'CANCELLED',
      statusCreatedAt: newStatusCreatedAt,
      cancelledAt: now,
      updatedAt: now,
      version: pickup.version + 1,
    };
    delete nextPickup.volunteerId;

    const nextAllocated = demand.allocatedQty - pickup.quantity;
    const nextDemandStatus = computeDemandStatus(
      demand.requestedQty,
      nextAllocated,
      demand.fulfilledQty,
    );

    const body: PickupMutationBody = { pickup: nextPickup };
    const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [
      {
        Update: {
          TableName: this.tables.pickupTasks,
          Key: { pickupId },
          UpdateExpression:
            'SET #status = :cancelled, statusCreatedAt = :newSk, cancelledAt = :now, updatedAt = :now, version = version + :one REMOVE volunteerId',
          ConditionExpression:
            '(#status = :open OR #status = :claimed) AND version = :expectedVersion',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':cancelled': 'CANCELLED',
            ':open': 'OPEN',
            ':claimed': 'CLAIMED',
            ':newSk': newStatusCreatedAt,
            ':now': now,
            ':one': 1,
            ':expectedVersion': pickup.version,
          },
        },
      },
      {
        Update: {
          TableName: this.tables.inventory,
          Key: { centerId: pickup.centerId, itemType: pickup.itemType },
          UpdateExpression:
            'SET reservedQty = reservedQty - :qty, availableQty = availableQty + :qty, version = version + :one, updatedAt = :now',
          ConditionExpression: 'reservedQty >= :qty AND version = :expectedInvVersion',
          ExpressionAttributeValues: {
            ':qty': pickup.quantity,
            ':one': 1,
            ':now': now,
            ':expectedInvVersion': inventory.version,
          },
        },
      },
      {
        Update: {
          TableName: this.tables.shelterDemand,
          Key: { shelterId: pickup.shelterId, itemType: pickup.itemType },
          UpdateExpression:
            'SET allocatedQty = allocatedQty - :qty, #status = :newDemandStatus, updatedAt = :now',
          ConditionExpression:
            'allocatedQty >= :qty AND allocatedQty = :expAlloc AND fulfilledQty = :expFulfilled AND requestedQty = :expReq',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':qty': pickup.quantity,
            ':newDemandStatus': nextDemandStatus,
            ':now': now,
            ':expAlloc': demand.allocatedQty,
            ':expFulfilled': demand.fulfilledQty,
            ':expReq': demand.requestedQty,
          },
        },
      },
      buildAuditTransactItem(
        {
          entityType: 'PICKUP',
          entityId: pickupId,
          action: 'PICKUP_CANCELLED',
          actorId: actor.userId,
          actorRole: actor.role,
          beforeState: { status: pickup.status },
          afterState: { status: 'CANCELLED', releasedQty: pickup.quantity },
          ...(reason ? { metadata: { reason } } : {}),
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

    return executeIdempotentTransaction<PickupMutationBody>({
      client: this.client,
      operationRepo: this.operationRepo,
      transactItems,
      actorId: actor.userId,
      idempotencyKey,
      requestHash,
      responseStatus: 200,
      responseBody: body,
      conflictMessage: `Cancellation failed due to concurrent state change on ${pickupId}`,
    });
  }

  async reassignPickup(
    pickupId: string,
    targetShelterId: string,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
  ): Promise<{ statusCode: number; body: PickupMutationBody }> {
    const requestHash = computeRequestHash('PICKUP_REASSIGN', { pickupId, targetShelterId });
    const replay = await checkIdempotency<PickupMutationBody>(
      this.operationRepo,
      actor.userId,
      idempotencyKey,
      requestHash,
    );
    if (replay) {
      return replay;
    }

    const pickup = await this.getPickup(pickupId);
    if (pickup.status !== 'OPEN' && pickup.status !== 'CLAIMED') {
      throw new AppError(
        `Cannot reassign pickup ${pickupId} in status ${pickup.status}; only uncollected pickups can be reassigned`,
        409,
        'CANNOT_REASSIGN_COLLECTED_PICKUP',
      );
    }

    if (pickup.shelterId === targetShelterId) {
      throw new AppError(
        'Target shelter must be different from current shelter',
        400,
        'SAME_SHELTER_REASSIGNMENT',
      );
    }

    const [center, oldDemand, targetShelter, targetDemand] = await Promise.all([
      this.centerRepo.getById(pickup.centerId),
      this.demandRepo.getByShelterAndItem(pickup.shelterId, pickup.itemType),
      this.shelterRepo.getById(targetShelterId),
      this.demandRepo.getByShelterAndItem(targetShelterId, pickup.itemType),
    ]);

    if (!center) {
      throw new AppError(`Center ${pickup.centerId} not found`, 404, 'CENTER_NOT_FOUND');
    }
    if (!oldDemand || oldDemand.allocatedQty < pickup.quantity) {
      throw new AppError(
        `Invalid allocated demand on source shelter ${pickup.shelterId}`,
        409,
        'INVALID_DEMAND_STATE',
      );
    }
    if (!targetShelter) {
      throw new AppError(`Target shelter ${targetShelterId} not found`, 404, 'SHELTER_NOT_FOUND');
    }
    if (!targetDemand) {
      throw new AppError(
        `Target shelter ${targetShelterId} has no registered demand for ${pickup.itemType}`,
        404,
        'TARGET_DEMAND_NOT_FOUND',
      );
    }

    const targetRemaining =
      targetDemand.requestedQty - (targetDemand.allocatedQty + targetDemand.fulfilledQty);
    if (targetRemaining < pickup.quantity) {
      throw new AppError(
        `Target shelter ${targetShelterId} remaining demand (${Math.max(0, targetRemaining)}) is less than pickup quantity (${pickup.quantity})`,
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

    const oldNextStatus = computeDemandStatus(
      oldDemand.requestedQty,
      oldDemand.allocatedQty - pickup.quantity,
      oldDemand.fulfilledQty,
    );
    const targetNextStatus = computeDemandStatus(
      targetDemand.requestedQty,
      targetDemand.allocatedQty + pickup.quantity,
      targetDemand.fulfilledQty,
    );

    const nextPickup: PickupTask = {
      ...pickup,
      shelterId: targetShelterId,
      region: targetShelter.region,
      distanceKm: newDistanceKm,
      updatedAt: now,
      version: pickup.version + 1,
    };

    const body: PickupMutationBody = { pickup: nextPickup };
    const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [
      {
        Update: {
          TableName: this.tables.pickupTasks,
          Key: { pickupId },
          UpdateExpression:
            'SET shelterId = :targetShelterId, #region = :targetRegion, distanceKm = :newDist, updatedAt = :now, version = version + :one',
          ConditionExpression:
            '(#status = :open OR #status = :claimed) AND shelterId = :oldShelterId AND version = :expectedVersion',
          ExpressionAttributeNames: {
            '#status': 'status',
            '#region': 'region',
          },
          ExpressionAttributeValues: {
            ':targetShelterId': targetShelterId,
            ':targetRegion': targetShelter.region,
            ':newDist': newDistanceKm,
            ':now': now,
            ':one': 1,
            ':open': 'OPEN',
            ':claimed': 'CLAIMED',
            ':oldShelterId': pickup.shelterId,
            ':expectedVersion': pickup.version,
          },
        },
      },
      {
        Update: {
          TableName: this.tables.shelterDemand,
          Key: { shelterId: pickup.shelterId, itemType: pickup.itemType },
          UpdateExpression:
            'SET allocatedQty = allocatedQty - :qty, #status = :oldNextStatus, updatedAt = :now',
          ConditionExpression:
            'allocatedQty >= :qty AND allocatedQty = :expAlloc AND fulfilledQty = :expFulfilled AND requestedQty = :expReq',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':qty': pickup.quantity,
            ':oldNextStatus': oldNextStatus,
            ':now': now,
            ':expAlloc': oldDemand.allocatedQty,
            ':expFulfilled': oldDemand.fulfilledQty,
            ':expReq': oldDemand.requestedQty,
          },
        },
      },
      {
        Update: {
          TableName: this.tables.shelterDemand,
          Key: { shelterId: targetShelterId, itemType: pickup.itemType },
          UpdateExpression:
            'SET allocatedQty = allocatedQty + :qty, #status = :targetNextStatus, updatedAt = :now',
          ConditionExpression:
            'allocatedQty = :expAlloc AND fulfilledQty = :expFulfilled AND requestedQty = :expReq',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':qty': pickup.quantity,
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
          entityId: pickupId,
          action: 'PICKUP_REASSIGNED',
          actorId: actor.userId,
          actorRole: actor.role,
          beforeState: { shelterId: pickup.shelterId },
          afterState: { shelterId: targetShelterId, distanceKm: newDistanceKm },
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

    return executeIdempotentTransaction<PickupMutationBody>({
      client: this.client,
      operationRepo: this.operationRepo,
      transactItems,
      actorId: actor.userId,
      idempotencyKey,
      requestHash,
      responseStatus: 200,
      responseBody: body,
      conflictMessage: `Reassignment failed due to concurrent state change on ${pickupId}`,
    });
  }

  /**
   * Allows an assigned Shelter Coordinator (or Admin) to confirm receipt of a COLLECTED or DELIVERED pickup.
   * If still COLLECTED, atomically transitions to DELIVERED and updates inventory + shelter demand.
   */
  async confirmDeliveryReceipt(
    pickupId: string,
    note: string | undefined,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
  ): Promise<{ statusCode: number; body: PickupMutationBody }> {
    const requestHash = computeRequestHash('PICKUP_CONFIRM_RECEIPT', { pickupId, note });
    const replay = await checkIdempotency<PickupMutationBody>(
      this.operationRepo,
      actor.userId,
      idempotencyKey,
      requestHash,
    );
    if (replay) {
      return replay;
    }

    const pickup = await this.getPickup(pickupId);
    const shelter = await this.shelterRepo.getById(pickup.shelterId);
    if (!shelter) {
      throw new AppError(`Shelter ${pickup.shelterId} not found`, 404, 'SHELTER_NOT_FOUND');
    }

    if (actor.role !== 'ADMIN' && !shelter.coordinatorIds.includes(actor.userId)) {
      throw new AppError(
        `User ${actor.userId} is not assigned to coordinate shelter ${pickup.shelterId}`,
        403,
        'FORBIDDEN',
      );
    }

    if (pickup.status !== 'COLLECTED' && pickup.status !== 'DELIVERED') {
      throw new AppError(
        `Receipt can only be confirmed for COLLECTED or DELIVERED pickups (current status: ${pickup.status})`,
        409,
        'INVALID_PICKUP_STATE',
      );
    }

    const now = new Date().toISOString();

    if (pickup.status === 'DELIVERED') {
      if (pickup.deliveryConfirmedBy) {
        throw new AppError(
          `Delivery receipt for pickup ${pickupId} was already confirmed`,
          409,
          'RECEIPT_ALREADY_CONFIRMED',
        );
      }

      const nextPickup: PickupTask = {
        ...pickup,
        deliveryConfirmedBy: actor.userId,
        deliveryConfirmedAt: now,
        updatedAt: now,
        version: pickup.version + 1,
      };
      const body: PickupMutationBody = { pickup: nextPickup };
      const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [
        {
          Update: {
            TableName: this.tables.pickupTasks,
            Key: { pickupId },
            UpdateExpression:
              'SET deliveryConfirmedBy = :by, deliveryConfirmedAt = :now, updatedAt = :now, version = version + :one',
            ConditionExpression:
              '#status = :delivered AND version = :expectedVersion AND attribute_not_exists(deliveryConfirmedBy)',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':by': actor.userId,
              ':now': now,
              ':one': 1,
              ':delivered': 'DELIVERED',
              ':expectedVersion': pickup.version,
            },
          },
        },
        buildAuditTransactItem(
          {
            entityType: 'PICKUP',
            entityId: pickupId,
            action: 'DELIVERY_RECEIPT_CONFIRMED',
            actorId: actor.userId,
            actorRole: actor.role,
            afterState: { deliveryConfirmedBy: actor.userId, ...(note ? { note } : {}) },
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

      return executeIdempotentTransaction<PickupMutationBody>({
        client: this.client,
        operationRepo: this.operationRepo,
        transactItems,
        actorId: actor.userId,
        idempotencyKey,
        requestHash,
        responseStatus: 200,
        responseBody: body,
        conflictMessage: `Receipt confirmation conflicted with concurrent update on ${pickupId}`,
      });
    }

    // COLLECTED -> DELIVERED + confirmed by coordinator
    const [inventory, demand] = await Promise.all([
      this.inventoryRepo.getByCenterAndItem(pickup.centerId, pickup.itemType),
      this.demandRepo.getByShelterAndItem(pickup.shelterId, pickup.itemType),
    ]);
    if (!inventory || inventory.inTransitQty < pickup.quantity) {
      throw new AppError(
        `Insufficient in-transit inventory for pickup ${pickupId}`,
        409,
        'INSUFFICIENT_IN_TRANSIT_INVENTORY',
      );
    }
    if (!demand || demand.allocatedQty < pickup.quantity) {
      throw new AppError(
        `Invalid allocated demand state for shelter ${pickup.shelterId}`,
        409,
        'INVALID_DEMAND_STATE',
      );
    }

    const newStatusCreatedAt = `DELIVERED#${pickup.createdAt}#${pickup.pickupId}`;
    const nextPickup: PickupTask = {
      ...pickup,
      status: 'DELIVERED',
      statusCreatedAt: newStatusCreatedAt,
      deliveredAt: now,
      deliveryConfirmedBy: actor.userId,
      deliveryConfirmedAt: now,
      updatedAt: now,
      version: pickup.version + 1,
    };

    const nextAllocated = demand.allocatedQty - pickup.quantity;
    const nextFulfilled = demand.fulfilledQty + pickup.quantity;
    const nextDemandStatus = computeDemandStatus(
      demand.requestedQty,
      nextAllocated,
      nextFulfilled,
    );

    const body: PickupMutationBody = { pickup: nextPickup };
    const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [
      {
        Update: {
          TableName: this.tables.pickupTasks,
          Key: { pickupId },
          UpdateExpression:
            'SET #status = :delivered, statusCreatedAt = :newSk, deliveredAt = :now, deliveryConfirmedBy = :by, deliveryConfirmedAt = :now, updatedAt = :now, version = version + :one',
          ConditionExpression: '#status = :collected AND version = :expectedVersion',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':delivered': 'DELIVERED',
            ':collected': 'COLLECTED',
            ':newSk': newStatusCreatedAt,
            ':by': actor.userId,
            ':now': now,
            ':one': 1,
            ':expectedVersion': pickup.version,
          },
        },
      },
      {
        Update: {
          TableName: this.tables.inventory,
          Key: { centerId: pickup.centerId, itemType: pickup.itemType },
          UpdateExpression:
            'SET inTransitQty = inTransitQty - :qty, distributedQty = distributedQty + :qty, version = version + :one, updatedAt = :now',
          ConditionExpression: 'inTransitQty >= :qty AND version = :expectedInvVersion',
          ExpressionAttributeValues: {
            ':qty': pickup.quantity,
            ':one': 1,
            ':now': now,
            ':expectedInvVersion': inventory.version,
          },
        },
      },
      {
        Update: {
          TableName: this.tables.shelterDemand,
          Key: { shelterId: pickup.shelterId, itemType: pickup.itemType },
          UpdateExpression:
            'SET allocatedQty = allocatedQty - :qty, fulfilledQty = fulfilledQty + :qty, #status = :newDemandStatus, updatedAt = :now',
          ConditionExpression:
            'allocatedQty >= :qty AND allocatedQty = :expAlloc AND fulfilledQty = :expFulfilled AND requestedQty = :expReq',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':qty': pickup.quantity,
            ':newDemandStatus': nextDemandStatus,
            ':now': now,
            ':expAlloc': demand.allocatedQty,
            ':expFulfilled': demand.fulfilledQty,
            ':expReq': demand.requestedQty,
          },
        },
      },
      buildAuditTransactItem(
        {
          entityType: 'PICKUP',
          entityId: pickupId,
          action: 'PICKUP_DELIVERED',
          actorId: actor.userId,
          actorRole: actor.role,
          beforeState: { status: pickup.status },
          afterState: {
            status: 'DELIVERED',
            quantity: pickup.quantity,
            deliveryConfirmedBy: actor.userId,
            ...(note ? { note } : {}),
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

    return executeIdempotentTransaction<PickupMutationBody>({
      client: this.client,
      operationRepo: this.operationRepo,
      transactItems,
      actorId: actor.userId,
      idempotencyKey,
      requestHash,
      responseStatus: 200,
      responseBody: body,
      conflictMessage: `Receipt confirmation conflicted with concurrent state change on ${pickupId}`,
    });
  }
}
