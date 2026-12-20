import { DescribeTableCommand } from '@aws-sdk/client-dynamodb';
import { dynamoDbClient, TABLE_NAMES } from '../config/dynamodb.js';
import { env } from '../config/env.js';
import type { HealthResponse } from '../types/health.js';

export interface DbHealthResponse extends HealthResponse {
  database: {
    status: 'connected';
    tablesChecked: number;
  };
}

/**
 * Returns the current service health status.
 */
export function getHealthStatus(): HealthResponse {
  return {
    status: 'healthy',
    service: env.SERVICE_NAME,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Verifies live connectivity to all six configured DynamoDB tables without exposing table names publicly.
 */
export async function getDatabaseHealthStatus(): Promise<DbHealthResponse> {
  const configuredTables = Object.values(TABLE_NAMES);
  await Promise.all(
    configuredTables.map((tableName) =>
      dynamoDbClient.send(new DescribeTableCommand({ TableName: tableName })),
    ),
  );

  return {
    ...getHealthStatus(),
    database: {
      status: 'connected',
      tablesChecked: configuredTables.length,
    },
  };
}
