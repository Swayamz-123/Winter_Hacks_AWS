import {
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES } from '../config/dynamodb.js';
import type { Shelter } from '../types/domain.js';
import { mapDynamoError } from './base.repository.js';

export class ShelterRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tableName: string = TABLE_NAMES.shelters,
  ) {}

  async create(shelter: Shelter): Promise<Shelter> {
    try {
      await this.client.send(
        new PutCommand({
          TableName: this.tableName,
          Item: shelter,
          ConditionExpression: 'attribute_not_exists(shelterId)',
        }),
      );
      return shelter;
    } catch (error) {
      mapDynamoError(error, `Shelter ${shelter.shelterId} already exists`);
    }
  }

  async getById(shelterId: string): Promise<Shelter | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { shelterId },
      }),
    );
    return (result.Item as Shelter | undefined) ?? null;
  }

  async listByRegion(region = 'default'): Promise<Shelter[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'RegionIndex',
        KeyConditionExpression: '#region = :region',
        ExpressionAttributeNames: { '#region': 'region' },
        ExpressionAttributeValues: { ':region': region },
      }),
    );
    return (result.Items as Shelter[] | undefined) ?? [];
  }

  async assignCoordinators(
    shelterId: string,
    coordinatorIds: string[],
    updatedAt: string,
  ): Promise<Shelter> {
    try {
      const result = await this.client.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { shelterId },
          UpdateExpression: 'SET coordinatorIds = :coordinatorIds, updatedAt = :updatedAt',
          ConditionExpression: 'attribute_exists(shelterId)',
          ExpressionAttributeValues: {
            ':coordinatorIds': coordinatorIds,
            ':updatedAt': updatedAt,
          },
          ReturnValues: 'ALL_NEW',
        }),
      );
      return result.Attributes as Shelter;
    } catch (error) {
      mapDynamoError(error, `Shelter ${shelterId} does not exist`);
    }
  }
}
