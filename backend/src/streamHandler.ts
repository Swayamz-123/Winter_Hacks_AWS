import type { AttributeValue } from '@aws-sdk/client-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import type { DynamoDBStreamEvent } from 'aws-lambda';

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

/**
 * AWS Lambda DynamoDB Streams handler emitting structured JSON logs to CloudWatch.
 */
export async function handler(event: DynamoDBStreamEvent): Promise<{ processed: number }> {
  const entries = parseOperationsStreamEvent(event);

  for (const entry of entries) {
    const payload = JSON.stringify({
      source: 'BlanketRunOperationsStream',
      ...entry,
    });
    if (entry.severity === 'WARN') {
      console.warn(payload);
    } else {
      console.log(payload);
    }
  }

  return { processed: entries.length };
}
