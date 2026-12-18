import { createHash, randomUUID } from 'node:crypto';
import {
  type DynamoDBDocumentClient,
  TransactWriteCommand,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { TABLE_NAMES } from '../config/dynamodb.js';
import { AppError } from '../middleware/notFound.middleware.js';
import { mapDynamoError } from '../repositories/base.repository.js';
import { OperationRepository } from '../repositories/operation.repository.js';
import type { OperationRecord, UserRole } from '../types/domain.js';
import { dispatchLocalAuditNotification } from './notification.service.js';

const DEFAULT_IDEMPOTENCY_TTL_SECONDS = 60 * 60 * 24;

export interface IdempotentReplay<T> {
  statusCode: number;
  body: T;
}

/**
 * Recursively canonicalizes JSON values with sorted object keys so hash comparison is key-order independent.
 */
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return Object.fromEntries(entries.map(([k, v]) => [k, canonicalize(v)]));
  }
  return value;
}

/**
 * Computes a deterministic SHA-256 hash of the action and canonicalized payload.
 */
export function computeRequestHash(action: string, payload: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize({ action, payload })))
    .digest('hex');
}

/**
 * Checks whether an idempotency key already exists for the actor.
 * Returns the cached response if payload matches, or throws 409 on payload mismatch.
 */
export async function checkIdempotency<T>(
  operationRepo: OperationRepository,
  actorId: string,
  idempotencyKey: string | undefined,
  requestHash: string,
): Promise<IdempotentReplay<T> | null> {
  if (!idempotencyKey) {
    return null;
  }

  const existing = await operationRepo.getIdempotencyRecord(actorId, idempotencyKey);
  if (!existing) {
    return null;
  }

  if (existing.requestHash !== requestHash) {
    throw new AppError(
      'Idempotency-Key was already used with a different request payload',
      409,
      'IDEMPOTENCY_CONFLICT',
    );
  }

  if (typeof existing.responseStatus !== 'number' || !existing.responseBody) {
    throw new AppError('Incomplete idempotency record', 409, 'IDEMPOTENCY_CONFLICT');
  }

  return {
    statusCode: existing.responseStatus,
    body: JSON.parse(existing.responseBody) as T,
  };
}

/**
 * Executes a DynamoDB TransactWriteCommand and resolves concurrent duplicate idempotent retries cleanly.
 */
export async function executeIdempotentTransaction<T>(params: {
  client: DynamoDBDocumentClient;
  operationRepo: OperationRepository;
  transactItems: NonNullable<TransactWriteCommandInput['TransactItems']>;
  actorId: string;
  idempotencyKey: string | undefined;
  requestHash: string;
  responseStatus: number;
  responseBody: T;
  conflictMessage: string;
}): Promise<IdempotentReplay<T>> {
  try {
    await params.client.send(
      new TransactWriteCommand({ TransactItems: params.transactItems }),
    );

    for (const item of params.transactItems) {
      if (
        'Put' in item &&
        item.Put?.Item &&
        (item.Put.Item as OperationRecord).recordType === 'AUDIT'
      ) {
        await dispatchLocalAuditNotification(item.Put.Item as OperationRecord);
      }
    }

    return { statusCode: params.responseStatus, body: params.responseBody };
  } catch (error) {
    if (params.idempotencyKey) {
      const replay = await checkIdempotency<T>(
        params.operationRepo,
        params.actorId,
        params.idempotencyKey,
        params.requestHash,
      );
      if (replay) {
        return replay;
      }
    }
    mapDynamoError(error, params.conflictMessage);
  }
}

export interface AuditInput {
  entityType: string;
  entityId: string;
  action: string;
  actorId: string;
  actorRole: UserRole | 'SYSTEM';
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  createdAt?: string;
}

/**
 * Builds a TransactWrite Put item for an immutable Operations audit record.
 */
export function buildAuditTransactItem(
  input: AuditInput,
  tableName: string = TABLE_NAMES.operations,
) {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const eventId = randomUUID();
  const record: OperationRecord = {
    pk: `AUDIT#${input.entityType}#${input.entityId}`,
    sk: `${createdAt}#${eventId}`,
    recordType: 'AUDIT',
    entityType: input.entityType,
    entityId: input.entityId,
    action: input.action,
    actorId: input.actorId,
    actorRole: input.actorRole,
    ...(input.beforeState ? { beforeState: input.beforeState } : {}),
    ...(input.afterState ? { afterState: input.afterState } : {}),
    ...(input.metadata ? { metadata: input.metadata } : {}),
    createdAt,
  };

  return {
    Put: {
      TableName: tableName,
      Item: record,
      ConditionExpression: 'attribute_not_exists(pk) AND attribute_not_exists(sk)',
    },
  };
}

/**
 * Builds a TransactWrite Put item for an atomic idempotency record with TTL.
 */
export function buildIdempotencyTransactItem(
  params: {
    actorId: string;
    idempotencyKey: string;
    requestHash: string;
    responseStatus: number;
    responseBody: unknown;
    createdAt?: string;
    ttlSeconds?: number;
  },
  tableName: string = TABLE_NAMES.operations,
) {
  const createdAt = params.createdAt ?? new Date().toISOString();
  const expiresAt =
    Math.floor(Date.now() / 1000) + (params.ttlSeconds ?? DEFAULT_IDEMPOTENCY_TTL_SECONDS);

  const record: OperationRecord = {
    pk: `IDEM#${params.actorId}#${params.idempotencyKey}`,
    sk: 'META',
    recordType: 'IDEMPOTENCY',
    actorId: params.actorId,
    idempotencyKey: params.idempotencyKey,
    requestHash: params.requestHash,
    responseStatus: params.responseStatus,
    responseBody: JSON.stringify(params.responseBody),
    expiresAt,
    createdAt,
  };

  return {
    Put: {
      TableName: tableName,
      Item: record,
      ConditionExpression: 'attribute_not_exists(pk)',
    },
  };
}
