import {
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES } from '../config/dynamodb.js';
import type { DemandStatus, ItemType, ShelterDemandRecord } from '../types/domain.js';
import { mapDynamoError } from './base.repository.js';

export class ShelterDemandRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tableName: string = TABLE_NAMES.shelterDemand,
  ) {}

  async getByShelterAndItem(
    shelterId: string,
    itemType: ItemType,
  ): Promise<ShelterDemandRecord | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { shelterId, itemType },
      }),
    );
    return (result.Item as ShelterDemandRecord | undefined) ?? null;
  }

  async listByShelter(shelterId: string): Promise<ShelterDemandRecord[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'shelterId = :shelterId',
        ExpressionAttributeValues: { ':shelterId': shelterId },
      }),
    );
    return (result.Items as ShelterDemandRecord[] | undefined) ?? [];
  }

  async listByStatus(status: DemandStatus): Promise<ShelterDemandRecord[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'StatusIndex',
        KeyConditionExpression: '#status = :status',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':status': status },
      }),
    );
    return (result.Items as ShelterDemandRecord[] | undefined) ?? [];
  }

  async createInitial(record: ShelterDemandRecord): Promise<ShelterDemandRecord> {
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.tableName,
          Item: record,
          ConditionExpression: 'attribute_not_exists(shelterId) AND attribute_not_exists(itemType)',
        }),
      );
      return record;
    } catch (error) {
      mapDynamoError(
        error,
        `Demand already exists for shelter ${record.shelterId} and item ${record.itemType}`,
      );
    }
  }
}
