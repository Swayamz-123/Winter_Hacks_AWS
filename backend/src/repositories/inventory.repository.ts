import {
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES } from '../config/dynamodb.js';
import type { InventoryRecord, ItemType } from '../types/domain.js';
import { mapDynamoError } from './base.repository.js';

export class InventoryRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tableName: string = TABLE_NAMES.inventory,
  ) {}

  async getByCenterAndItem(centerId: string, itemType: ItemType): Promise<InventoryRecord | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { centerId, itemType },
      }),
    );
    return (result.Item as InventoryRecord | undefined) ?? null;
  }

  async listByCenter(centerId: string): Promise<InventoryRecord[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'centerId = :centerId',
        ExpressionAttributeValues: { ':centerId': centerId },
      }),
    );
    return (result.Items as InventoryRecord[] | undefined) ?? [];
  }

  async listByItemType(itemType: ItemType): Promise<InventoryRecord[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'ItemTypeIndex',
        KeyConditionExpression: 'itemType = :itemType',
        ExpressionAttributeValues: { ':itemType': itemType },
      }),
    );
    return (result.Items as InventoryRecord[] | undefined) ?? [];
  }

  async createInitial(record: InventoryRecord): Promise<InventoryRecord> {
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.tableName,
          Item: record,
          ConditionExpression: 'attribute_not_exists(centerId) AND attribute_not_exists(itemType)',
        }),
      );
      return record;
    } catch (error) {
      mapDynamoError(
        error,
        `Inventory already initialized for center ${record.centerId} and item ${record.itemType}`,
      );
    }
  }
}
