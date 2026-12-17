import { type DynamoDBDocumentClient, GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES } from '../config/dynamodb.js';
import type { PickupTask } from '../types/domain.js';

export class PickupTaskRepository {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tableName: string = TABLE_NAMES.pickupTasks,
  ) {}

  async getById(pickupId: string): Promise<PickupTask | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { pickupId },
      }),
    );
    return (result.Item as PickupTask | undefined) ?? null;
  }

  async listOpenByRegion(region = 'default'): Promise<PickupTask[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'OpenPickupsByRegionIndex',
        KeyConditionExpression: '#region = :region AND begins_with(statusCreatedAt, :prefix)',
        ExpressionAttributeNames: { '#region': 'region' },
        ExpressionAttributeValues: {
          ':region': region,
          ':prefix': 'OPEN#',
        },
      }),
    );
    return (result.Items as PickupTask[] | undefined) ?? [];
  }

  async listByVolunteer(volunteerId: string): Promise<PickupTask[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'VolunteerAssignmentsIndex',
        KeyConditionExpression: 'volunteerId = :volunteerId',
        ExpressionAttributeValues: { ':volunteerId': volunteerId },
        ScanIndexForward: false,
      }),
    );
    return (result.Items as PickupTask[] | undefined) ?? [];
  }

  async listByShelter(shelterId: string): Promise<PickupTask[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'ShelterHistoryIndex',
        KeyConditionExpression: 'shelterId = :shelterId',
        ExpressionAttributeValues: { ':shelterId': shelterId },
        ScanIndexForward: false,
      }),
    );
    return (result.Items as PickupTask[] | undefined) ?? [];
  }

  async listByCenter(centerId: string): Promise<PickupTask[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'CenterPickupsIndex',
        KeyConditionExpression: 'centerId = :centerId',
        ExpressionAttributeValues: { ':centerId': centerId },
        ScanIndexForward: false,
      }),
    );
    return (result.Items as PickupTask[] | undefined) ?? [];
  }
}
