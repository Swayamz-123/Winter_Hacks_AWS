import type { AttributeValue } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import type { DynamoDBBatchItemFailure, DynamoDBBatchResponse, DynamoDBStreamEvent } from 'aws-lambda';
import { NotificationService } from './services/notification.service.js';
import type { OperationRecord } from './types/domain.js';

export interface ProcessedStreamEvent {
  eventID?: string;
  eventName?: string;
  recordType?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  actorId?: string;
  severity: 'INFO' | 'WARN';
}

/**
 * Transforms DynamoDB Stream records into structured CloudWatch audit/alert log entries.
 */
export function parseOperationsStreamEvent(
  event: DynamoDBStreamEvent,
): ProcessedStreamEvent[] {
  const results: ProcessedStreamEvent[] = [];

  for (const record of event.Records) {
    const rawNewImage = record.dynamodb?.NewImage;
    if (!rawNewImage) {
      continue;
    }

    const item = unmarshall(rawNewImage as Record<string, AttributeValue>);
    const action = typeof item.action === 'string' ? item.action : undefined;
    const recordType = typeof item.recordType === 'string' ? item.recordType : undefined;

    if (recordType !== 'AUDIT') {
      continue;
    }

    const severity: 'INFO' | 'WARN' =
      action === 'DEMAND_UPDATED_OVER_ALLOCATED' || action === 'INVENTORY_WRITTEN_OFF'
        ? 'WARN'
        : 'INFO';

    results.push({
      ...(record.eventID ? { eventID: record.eventID } : {}),
      ...(record.eventName ? { eventName: record.eventName } : {}),
      recordType,
      ...(action ? { action } : {}),
      ...(typeof item.entityType === 'string' ? { entityType: item.entityType } : {}),
      ...(typeof item.entityId === 'string' ? { entityId: item.entityId } : {}),
      ...(typeof item.actorId === 'string' ? { actorId: item.actorId } : {}),
      severity,
    });
  }

  return results;
}

export interface StreamHandlerDeps {
  notificationService?: NotificationService;
  skipNotifications?: boolean;
}

/**
 * Idempotent AWS Lambda DynamoDB Streams handler:
 * 1) Emits structured CloudWatch JSON logs.
 * 2) Materializes deduplicated in-app notifications in OperationsTable.
 * 3) Reports individual record failures via batchItemFailures for safe retries.
 */
export async function processOperationsStream(
  event: DynamoDBStreamEvent,
  deps: StreamHandlerDeps = {},
): Promise<{ processed: number; notificationsWritten: number } & DynamoDBBatchResponse> {
  const notificationService = deps.notificationService ?? new NotificationService();
  const batchItemFailures: DynamoDBBatchItemFailure[] = [];
  let processed = 0;
  let notificationsWritten = 0;

  for (const record of event.Records) {
    const rawNewImage = record.dynamodb?.NewImage;
    if (!rawNewImage) {
      continue;
    }

    try {
      const item = unmarshall(rawNewImage as Record<string, AttributeValue>) as unknown as OperationRecord;
      if (item.recordType !== 'AUDIT') {
        continue;
      }

      const severity: 'INFO' | 'WARN' =
        item.action === 'DEMAND_UPDATED_OVER_ALLOCATED' || item.action === 'INVENTORY_WRITTEN_OFF'
          ? 'WARN'
          : 'INFO';

      const payload = JSON.stringify({
        source: 'BlanketRunOperationsStream',
        ...(record.eventID ? { eventID: record.eventID } : {}),
        ...(record.eventName ? { eventName: record.eventName } : {}),
        recordType: item.recordType,
        ...(item.action ? { action: item.action } : {}),
        ...(item.entityType ? { entityType: item.entityType } : {}),
        ...(item.entityId ? { entityId: item.entityId } : {}),
        ...(item.actorId ? { actorId: item.actorId } : {}),
        severity,
      });

      if (severity === 'WARN') {
        console.warn(payload);
      } else {
        console.log(payload);
      }

      if (!deps.skipNotifications) {
        notificationsWritten += await notificationService.processAuditRecord(item);
      }
      processed += 1;
    } catch (error) {
      console.error(
        JSON.stringify({
          source: 'BlanketRunOperationsStream',
          level: 'error',
          eventID: record.eventID,
          message: error instanceof Error ? error.message : 'Stream record processing failed',
        }),
      );
      if (record.eventID) {
        batchItemFailures.push({ itemIdentifier: record.eventID });
      }
    }
  }

  return { processed, notificationsWritten, batchItemFailures };
}

export async function handler(event: DynamoDBStreamEvent) {
  return processOperationsStream(event);
}
