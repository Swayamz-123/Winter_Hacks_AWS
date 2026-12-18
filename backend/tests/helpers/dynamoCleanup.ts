import { DescribeTableCommand } from '@aws-sdk/client-dynamodb';
import { DeleteCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { docClient, dynamoDbClient, TABLE_NAMES } from '../../src/config/dynamodb.js';
import { ensureLocalTables } from '../../src/db/tables.js';
import { ITEM_TYPES } from '../../src/types/domain.js';

export interface TestCleanupTracker {
  centerIds: string[];
  shelterIds: string[];
  pickupIds: string[];
  operationKeys: Array<{ pk: string; sk: string }>;
}

export function createCleanupTracker(): TestCleanupTracker {
  return {
    centerIds: [],
    shelterIds: [],
    pickupIds: [],
    operationKeys: [],
  };
}

/**
 * Verifies DynamoDB Local connectivity, ensures all 6 tables exist, and confirms GSIs are ACTIVE.
 */
export async function ensureTestDynamoReady(endpoint?: string): Promise<boolean> {
  if (!endpoint) {
    return false;
  }
  try {
    await ensureLocalTables(dynamoDbClient, TABLE_NAMES);
    const tableList = Object.values(TABLE_NAMES);
    for (const tableName of tableList) {
      const desc = await dynamoDbClient.send(new DescribeTableCommand({ TableName: tableName }));
      if (desc.Table?.TableStatus !== 'ACTIVE') {
        return false;
      }
      const gsis = desc.Table.GlobalSecondaryIndexes ?? [];
      if (gsis.some((gsi) => gsi.IndexStatus !== 'ACTIVE')) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Deletes all DynamoDB items created during an integration test run.
 */
export async function cleanupTestData(tracker: TestCleanupTracker): Promise<void> {
  const uniqueCenters = [...new Set(tracker.centerIds)];
  const uniqueShelters = [...new Set(tracker.shelterIds)];
  const uniquePickups = [...new Set(tracker.pickupIds)];

  // Delete inventory & audit records for centers
  for (const centerId of uniqueCenters) {
    for (const itemType of ITEM_TYPES) {
      await docClient.send(
        new DeleteCommand({
          TableName: TABLE_NAMES.inventory,
          Key: { centerId, itemType },
        }),
      );
      await deleteAuditByPk(`AUDIT#INVENTORY#${centerId}#${itemType}`);
    }
    const centerPickups = await docClient.send(
      new QueryCommand({
        TableName: TABLE_NAMES.pickupTasks,
        IndexName: 'CenterPickupsIndex',
        KeyConditionExpression: 'centerId = :cid',
        ExpressionAttributeValues: { ':cid': centerId },
      }),
    );
    for (const p of centerPickups.Items ?? []) {
      uniquePickups.push(String(p.pickupId));
    }
    await deleteAuditByPk(`AUDIT#CENTER#${centerId}`);
    await docClient.send(
      new DeleteCommand({
        TableName: TABLE_NAMES.centers,
        Key: { centerId },
      }),
    );
  }

  // Delete demand & audit records for shelters
  for (const shelterId of uniqueShelters) {
    for (const itemType of ITEM_TYPES) {
      await docClient.send(
        new DeleteCommand({
          TableName: TABLE_NAMES.shelterDemand,
          Key: { shelterId, itemType },
        }),
      );
      await deleteAuditByPk(`AUDIT#SHELTER_DEMAND#${shelterId}#${itemType}`);
    }
    const shelterPickups = await docClient.send(
      new QueryCommand({
        TableName: TABLE_NAMES.pickupTasks,
        IndexName: 'ShelterHistoryIndex',
        KeyConditionExpression: 'shelterId = :sid',
        ExpressionAttributeValues: { ':sid': shelterId },
      }),
    );
    for (const p of shelterPickups.Items ?? []) {
      uniquePickups.push(String(p.pickupId));
    }
    await deleteAuditByPk(`AUDIT#SHELTER#${shelterId}`);
    await docClient.send(
      new DeleteCommand({
        TableName: TABLE_NAMES.shelters,
        Key: { shelterId },
      }),
    );
  }

  // Delete pickup tasks & pickup audit records
  for (const pickupId of [...new Set(uniquePickups)]) {
    await deleteAuditByPk(`AUDIT#PICKUP#${pickupId}`);
    await docClient.send(
      new DeleteCommand({
        TableName: TABLE_NAMES.pickupTasks,
        Key: { pickupId },
      }),
    );
  }

  // Delete tracked operations (e.g., idempotency / notifications)
  for (const key of tracker.operationKeys) {
    await docClient.send(
      new DeleteCommand({
        TableName: TABLE_NAMES.operations,
        Key: key,
      }),
    );
  }
}

async function deleteAuditByPk(pk: string): Promise<void> {
  const res = await docClient.send(
    new QueryCommand({
      TableName: TABLE_NAMES.operations,
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: { ':pk': pk },
    }),
  );
  for (const item of res.Items ?? []) {
    await docClient.send(
      new DeleteCommand({
        TableName: TABLE_NAMES.operations,
        Key: { pk: String(item.pk), sk: String(item.sk) },
      }),
    );
  }
}
