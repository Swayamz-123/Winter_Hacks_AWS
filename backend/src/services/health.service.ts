import { DescribeTableCommand } from '@aws-sdk/client-dynamodb';
import { dynamoDbClient, TABLE_NAMES } from '../config/dynamodb.js';
import { env } from '../config/env.js';
import type { HealthResponse } from '../types/health.js';

export interface DbHealthResponse extends HealthResponse {
  database: {
    status: 'connected';
    region: string;
    endpoint: string;
    tables: string[];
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
 * Verifies live connectivity to all six configured DynamoDB tables using least-privilege DescribeTable.
 */
export async function getDatabaseHealthStatus(): Promise<DbHealthResponse> {
  const configuredTables = Object.values(TABLE_NAMES);
  const described = await Promise.all(
    configuredTables.map(async (tableName) => {
      const res = await dynamoDbClient.send(
        new DescribeTableCommand({ TableName: tableName }),
      );
      return res.Table?.TableName ?? tableName;
    }),
  );

  return {
    ...getHealthStatus(),
    database: {
      status: 'connected',
      region: env.AWS_REGION,
      endpoint: env.DYNAMODB_ENDPOINT ?? 'aws-managed',
      tables: described.sort(),
    },
  };
}
