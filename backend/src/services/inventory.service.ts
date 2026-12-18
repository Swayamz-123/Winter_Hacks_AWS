import {
  type DynamoDBDocumentClient,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES, type TableNames } from '../config/dynamodb.js';
import { AppError } from '../middleware/notFound.middleware.js';
import { CenterRepository } from '../repositories/center.repository.js';
import { InventoryRepository } from '../repositories/inventory.repository.js';
import { OperationRepository } from '../repositories/operation.repository.js';
import type { AuthenticatedUser } from '../types/auth.js';
import type { InventoryRecord } from '../types/domain.js';
import type { InventoryMutationInput } from '../validators/inventory.validator.js';
import {
  buildAuditTransactItem,
  buildIdempotencyTransactItem,
  checkIdempotency,
  computeRequestHash,
  executeIdempotentTransaction,
} from './idempotency.service.js';

/**
 * Verifies the mandatory inventory accounting invariant and non-negativity.
 */
export function assertInventoryInvariant(record: InventoryRecord): void {
  const fields = [
    record.totalReceived,
    record.availableQty,
    record.reservedQty,
    record.inTransitQty,
    record.distributedQty,
    record.writtenOffQty,
  ];

  if (fields.some((qty) => !Number.isInteger(qty) || qty < 0)) {
    throw new AppError('Inventory quantities must be non-negative integers', 400, 'INVALID_INVENTORY');
  }

  const sum =
    record.availableQty +
    record.reservedQty +
    record.inTransitQty +
    record.distributedQty +
    record.writtenOffQty;

  if (record.totalReceived !== sum) {
    throw new AppError(
      `Inventory invariant violated for ${record.centerId}/${record.itemType}: totalReceived=${record.totalReceived} != sum=${sum}`,
      500,
      'INVENTORY_INVARIANT_VIOLATION',
    );
  }
}

export interface InventoryMutationResult {
  statusCode: number;
  body: { inventory: InventoryRecord };
}

export class InventoryService {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tables: TableNames = TABLE_NAMES,
    private readonly centerRepo = new CenterRepository(client, tables.centers),
    private readonly inventoryRepo = new InventoryRepository(client, tables.inventory),
    private readonly operationRepo = new OperationRepository(client, tables.operations),
  ) {}

  private async verifyCenterAuthorization(centerId: string, actor: AuthenticatedUser) {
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

    return center;
  }

  async listCenterInventory(
    centerId: string,
    actor?: AuthenticatedUser,
  ): Promise<InventoryRecord[]> {
    if (actor) {
      await this.verifyCenterAuthorization(centerId, actor);
    } else {
      const center = await this.centerRepo.getById(centerId);
      if (!center) {
        throw new AppError(`Center ${centerId} not found`, 404, 'CENTER_NOT_FOUND');
      }
    }
    return this.inventoryRepo.listByCenter(centerId);
  }

  async receiveDonation(
    centerId: string,
    input: InventoryMutationInput,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
  ): Promise<InventoryMutationResult> {
    await this.verifyCenterAuthorization(centerId, actor);

    const requestHash = computeRequestHash('INVENTORY_RECEIVE', { centerId, ...input });
    const replay = await checkIdempotency<{ inventory: InventoryRecord }>(
      this.operationRepo,
      actor.userId,
      idempotencyKey,
      requestHash,
    );
    if (replay) {
      return replay;
    }

    const existing = await this.inventoryRepo.getByCenterAndItem(centerId, input.itemType);
    const now = new Date().toISOString();

    const next: InventoryRecord = existing
      ? {
          ...existing,
          totalReceived: existing.totalReceived + input.quantity,
          availableQty: existing.availableQty + input.quantity,
          version: existing.version + 1,
          updatedAt: now,
        }
      : {
          centerId,
          itemType: input.itemType,
          totalReceived: input.quantity,
          availableQty: input.quantity,
          reservedQty: 0,
          inTransitQty: 0,
          distributedQty: 0,
          writtenOffQty: 0,
          version: 1,
          updatedAt: now,
        };

    assertInventoryInvariant(next);

    const responseBody = { inventory: next };
    const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [
      existing
        ? {
            Update: {
              TableName: this.tables.inventory,
              Key: { centerId, itemType: input.itemType },
              UpdateExpression:
                'SET totalReceived = totalReceived + :qty, availableQty = availableQty + :qty, version = version + :one, updatedAt = :now',
              ConditionExpression: 'version = :expectedVersion',
              ExpressionAttributeValues: {
                ':qty': input.quantity,
                ':one': 1,
                ':now': now,
                ':expectedVersion': existing.version,
              },
            },
          }
        : {
            Put: {
              TableName: this.tables.inventory,
              Item: next,
              ConditionExpression: 'attribute_not_exists(centerId) AND attribute_not_exists(itemType)',
            },
          },
      buildAuditTransactItem(
        {
          entityType: 'INVENTORY',
          entityId: `${centerId}#${input.itemType}`,
          action: 'DONATION_RECEIVED',
          actorId: actor.userId,
          actorRole: actor.role,
          ...(existing ? { beforeState: existing as unknown as Record<string, unknown> } : {}),
          afterState: next as unknown as Record<string, unknown>,
          metadata: { quantity: input.quantity, ...(input.note ? { note: input.note } : {}) },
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
            responseBody,
            createdAt: now,
          },
          this.tables.operations,
        ),
      );
    }

    return executeIdempotentTransaction<{ inventory: InventoryRecord }>({
      client: this.client,
      operationRepo: this.operationRepo,
      transactItems,
      actorId: actor.userId,
      idempotencyKey,
      requestHash,
      responseStatus: 200,
      responseBody,
      conflictMessage: 'Concurrent inventory modification detected; please retry',
    });
  }

  async writeOffInventory(
    centerId: string,
    input: InventoryMutationInput,
    actor: AuthenticatedUser,
    idempotencyKey?: string,
  ): Promise<InventoryMutationResult> {
    await this.verifyCenterAuthorization(centerId, actor);

    const requestHash = computeRequestHash('INVENTORY_WRITEOFF', { centerId, ...input });
    const replay = await checkIdempotency<{ inventory: InventoryRecord }>(
      this.operationRepo,
      actor.userId,
      idempotencyKey,
      requestHash,
    );
    if (replay) {
      return replay;
    }

    const existing = await this.inventoryRepo.getByCenterAndItem(centerId, input.itemType);
    if (!existing) {
      throw new AppError(
        `No inventory found for ${input.itemType} at center ${centerId}`,
        404,
        'INVENTORY_NOT_FOUND',
      );
    }

    if (existing.availableQty < input.quantity) {
      throw new AppError(
        `Insufficient available ${input.itemType}: available=${existing.availableQty}, requested=${input.quantity}`,
        409,
        'INSUFFICIENT_INVENTORY',
      );
    }

    const now = new Date().toISOString();
    const next: InventoryRecord = {
      ...existing,
      availableQty: existing.availableQty - input.quantity,
      writtenOffQty: existing.writtenOffQty + input.quantity,
      version: existing.version + 1,
      updatedAt: now,
    };

    assertInventoryInvariant(next);

    const responseBody = { inventory: next };
    const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [
      {
        Update: {
          TableName: this.tables.inventory,
          Key: { centerId, itemType: input.itemType },
          UpdateExpression:
            'SET availableQty = availableQty - :qty, writtenOffQty = writtenOffQty + :qty, version = version + :one, updatedAt = :now',
          ConditionExpression: 'availableQty >= :qty AND version = :expectedVersion',
          ExpressionAttributeValues: {
            ':qty': input.quantity,
            ':one': 1,
            ':now': now,
            ':expectedVersion': existing.version,
          },
        },
      },
      buildAuditTransactItem(
        {
          entityType: 'INVENTORY',
          entityId: `${centerId}#${input.itemType}`,
          action: 'INVENTORY_WRITTEN_OFF',
          actorId: actor.userId,
          actorRole: actor.role,
          beforeState: existing as unknown as Record<string, unknown>,
          afterState: next as unknown as Record<string, unknown>,
          metadata: { quantity: input.quantity, ...(input.note ? { note: input.note } : {}) },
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
            responseBody,
            createdAt: now,
          },
          this.tables.operations,
        ),
      );
    }

    return executeIdempotentTransaction<{ inventory: InventoryRecord }>({
      client: this.client,
      operationRepo: this.operationRepo,
      transactItems,
      actorId: actor.userId,
      idempotencyKey,
      requestHash,
      responseStatus: 200,
      responseBody,
      conflictMessage: 'Insufficient available inventory or concurrent update',
    });
  }
}
