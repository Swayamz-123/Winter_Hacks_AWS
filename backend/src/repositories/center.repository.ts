import {
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES } from '../config/dynamodb.js';
import type { Center } from '../types/domain.js';
import { mapDynamoError } from './base.repository.js';

export class CenterRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tableName: string = TABLE_NAMES.centers,
  ) {}

  async create(center: Center): Promise<Center> {
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.tableName,
          Item: center,
          ConditionExpression: 'attribute_not_exists(centerId)',
        }),
      );
      return center;
    } catch (error) {
      mapDynamoError(error, `Center ${center.centerId} already exists`);
    }
  }

  async getById(centerId: string): Promise<Center | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { centerId },
      }),
    );
    return (result.Item as Center | undefined) ?? null;
  }

  async listByRegion(region = 'default'): Promise<Center[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'RegionIndex',
        KeyConditionExpression: '#region = :region',
        ExpressionAttributeNames: { '#region': 'region' },
        ExpressionAttributeValues: { ':region': region },
      }),
    );
    return (result.Items as Center[] | undefined) ?? [];
  }

  async assignManagers(centerId: string, managerIds: string[], updatedAt: string): Promise<Center> {
    try {
      const result = await this.client.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { centerId },
          UpdateExpression: 'SET managerIds = :managerIds, updatedAt = :updatedAt',
          ConditionExpression: 'attribute_exists(centerId)',
          ExpressionAttributeValues: {
            ':managerIds': managerIds,
            ':updatedAt': updatedAt,
          },
          ReturnValues: 'ALL_NEW',
        }),
      );
      return result.Attributes as Center;
    } catch (error) {
      mapDynamoError(error, `Center ${centerId} does not exist`);
    }
  }
}
