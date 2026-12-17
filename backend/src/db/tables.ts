import {
  CreateTableCommand,
  type CreateTableCommandInput,
  DescribeTableCommand,
  type DynamoDBClient,
  ResourceInUseException,
  ResourceNotFoundException,
  UpdateTimeToLiveCommand,
} from '@aws-sdk/client-dynamodb';
import { TABLE_NAMES, type TableNames } from '../config/dynamodb.js';

/**
 * Returns CreateTable definitions for all six logical Blanket Run DynamoDB tables.
 */
export function buildTableDefinitions(names: TableNames = TABLE_NAMES): CreateTableCommandInput[] {
  return [
    {
      TableName: names.centers,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [
        { AttributeName: 'centerId', AttributeType: 'S' },
        { AttributeName: 'region', AttributeType: 'S' },
      ],
      KeySchema: [{ AttributeName: 'centerId', KeyType: 'HASH' }],
      GlobalSecondaryIndexes: [
        {
          IndexName: 'RegionIndex',
          KeySchema: [
            { AttributeName: 'region', KeyType: 'HASH' },
            { AttributeName: 'centerId', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
      ],
    },
    {
      TableName: names.shelters,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [
        { AttributeName: 'shelterId', AttributeType: 'S' },
        { AttributeName: 'region', AttributeType: 'S' },
      ],
      KeySchema: [{ AttributeName: 'shelterId', KeyType: 'HASH' }],
      GlobalSecondaryIndexes: [
        {
          IndexName: 'RegionIndex',
          KeySchema: [
            { AttributeName: 'region', KeyType: 'HASH' },
            { AttributeName: 'shelterId', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
      ],
    },
    {
      TableName: names.inventory,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [
        { AttributeName: 'centerId', AttributeType: 'S' },
        { AttributeName: 'itemType', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'centerId', KeyType: 'HASH' },
        { AttributeName: 'itemType', KeyType: 'RANGE' },
      ],
      GlobalSecondaryIndexes: [
        {
          IndexName: 'ItemTypeIndex',
          KeySchema: [
            { AttributeName: 'itemType', KeyType: 'HASH' },
            { AttributeName: 'centerId', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
      ],
    },
    {
      TableName: names.shelterDemand,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [
        { AttributeName: 'shelterId', AttributeType: 'S' },
        { AttributeName: 'itemType', AttributeType: 'S' },
        { AttributeName: 'status', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'shelterId', KeyType: 'HASH' },
        { AttributeName: 'itemType', KeyType: 'RANGE' },
      ],
      GlobalSecondaryIndexes: [
        {
          IndexName: 'StatusIndex',
          KeySchema: [
            { AttributeName: 'status', KeyType: 'HASH' },
            { AttributeName: 'shelterId', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
      ],
    },
    {
      TableName: names.pickupTasks,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [
        { AttributeName: 'pickupId', AttributeType: 'S' },
        { AttributeName: 'region', AttributeType: 'S' },
        { AttributeName: 'statusCreatedAt', AttributeType: 'S' },
        { AttributeName: 'volunteerId', AttributeType: 'S' },
        { AttributeName: 'updatedAt', AttributeType: 'S' },
        { AttributeName: 'shelterId', AttributeType: 'S' },
        { AttributeName: 'centerId', AttributeType: 'S' },
        { AttributeName: 'createdAt', AttributeType: 'S' },
      ],
      KeySchema: [{ AttributeName: 'pickupId', KeyType: 'HASH' }],
      GlobalSecondaryIndexes: [
        {
          IndexName: 'OpenPickupsByRegionIndex',
          KeySchema: [
            { AttributeName: 'region', KeyType: 'HASH' },
            { AttributeName: 'statusCreatedAt', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
        {
          IndexName: 'VolunteerAssignmentsIndex',
          KeySchema: [
            { AttributeName: 'volunteerId', KeyType: 'HASH' },
            { AttributeName: 'updatedAt', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
        {
          IndexName: 'ShelterHistoryIndex',
          KeySchema: [
            { AttributeName: 'shelterId', KeyType: 'HASH' },
            { AttributeName: 'createdAt', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
        {
          IndexName: 'CenterPickupsIndex',
          KeySchema: [
            { AttributeName: 'centerId', KeyType: 'HASH' },
            { AttributeName: 'createdAt', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
      ],
    },
    {
      TableName: names.operations,
      BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [
        { AttributeName: 'pk', AttributeType: 'S' },
        { AttributeName: 'sk', AttributeType: 'S' },
        { AttributeName: 'recordType', AttributeType: 'S' },
        { AttributeName: 'createdAt', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'pk', KeyType: 'HASH' },
        { AttributeName: 'sk', KeyType: 'RANGE' },
      ],
      GlobalSecondaryIndexes: [
        {
          IndexName: 'RecordTypeTimelineIndex',
          KeySchema: [
            { AttributeName: 'recordType', KeyType: 'HASH' },
            { AttributeName: 'createdAt', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
      ],
    },
  ];
}

async function tableExists(client: DynamoDBClient, tableName: string): Promise<boolean> {
  try {
    await client.send(new DescribeTableCommand({ TableName: tableName }));
    return true;
  } catch (error) {
    if (error instanceof ResourceNotFoundException) {
      return false;
    }
    throw error;
  }
}

/**
 * Idempotently creates all local DynamoDB tables and configures TTL on Operations.
 */
export async function ensureLocalTables(
  client: DynamoDBClient,
  names: TableNames = TABLE_NAMES,
): Promise<{ created: string[]; existing: string[] }> {
  const definitions = buildTableDefinitions(names);
  const created: string[] = [];
  const existing: string[] = [];

  for (const definition of definitions) {
    const tableName = definition.TableName!;
    if (await tableExists(client, tableName)) {
      existing.push(tableName);
      continue;
    }

    try {
      await client.send(new CreateTableCommand(definition));
      created.push(tableName);
    } catch (error) {
      if (error instanceof ResourceInUseException) {
        existing.push(tableName);
      } else {
        throw error;
      }
    }
  }

  try {
    await client.send(
      new UpdateTimeToLiveCommand({
        TableName: names.operations,
        TimeToLiveSpecification: {
          Enabled: true,
          AttributeName: 'expiresAt',
        },
      }),
    );
  } catch (error) {
    // DynamoDB Local may reject duplicate TTL enable calls if already enabled.
    const message = error instanceof Error ? error.message : '';
    if (!message.includes('already enabled')) {
      throw error;
    }
  }

  return { created, existing };
}
