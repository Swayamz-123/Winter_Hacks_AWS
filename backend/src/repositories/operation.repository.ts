import {
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES } from '../config/dynamodb.js';
import type { OperationRecord } from '../types/domain.js';

export class OperationRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tableName: string = TABLE_NAMES.operations,
  ) {}

  async getIdempotencyRecord(
    actorId: string,
    idempotencyKey: string,
  ): Promise<OperationRecord | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          pk: `IDEM#${actorId}#${idempotencyKey}`,
          sk: 'META',
        },
      }),
    );
    return (result.Item as OperationRecord | undefined) ?? null;
  }

  async putAuditRecord(record: OperationRecord): Promise<void> {
    await this.client.send(
      new PutCommand({
        TableName: this.tableName,
        Item: record,
      }),
    );
  }

  async listAuditByEntity(entityType: string, entityId: string): Promise<OperationRecord[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: {
          ':pk': `AUDIT#${entityType}#${entityId}`,
        },
        ScanIndexForward: false,
      }),
    );
    return (result.Items as OperationRecord[] | undefined) ?? [];
  }

  async listRecentAudits(limit = 50): Promise<OperationRecord[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'RecordTypeTimelineIndex',
        KeyConditionExpression: 'recordType = :recordType',
        ExpressionAttributeValues: { ':recordType': 'AUDIT' },
        ScanIndexForward: false,
        Limit: limit,
      }),
    );
    return (result.Items as OperationRecord[] | undefined) ?? [];
  }
}
