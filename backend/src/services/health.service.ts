import { ListTablesCommand } from '@aws-sdk/client-dynamodb';
import { dynamoDbClient } from '../config/dynamodb.js';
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
 * Verifies live connectivity to DynamoDB (local emulator or AWS managed).
 */
export async function getDatabaseHealthStatus(): Promise<DbHealthResponse> {
  const result = await dynamoDbClient.send(new ListTablesCommand({ Limit: 20 }));

  return {
    ...getHealthStatus(),
    database: {
      status: 'connected',
      region: env.AWS_REGION,
      endpoint: env.DYNAMODB_ENDPOINT ?? 'aws-managed',
      tables: result.TableNames ?? [],
    },
  };
}
