import { pathToFileURL } from 'node:url';
import { dynamoDbClient, TABLE_NAMES } from '../config/dynamodb.js';
import { env } from '../config/env.js';
import { ensureLocalTables } from './tables.js';

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Ensures DynamoDB Local tables exist, retrying briefly while the emulator boots.
 */
export async function initLocalTablesWithRetry(maxAttempts = 10, delayMs = 1500): Promise<void> {
  if (!env.DYNAMODB_ENDPOINT) {
    return;
  }

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await ensureLocalTables(dynamoDbClient, TABLE_NAMES);
      console.log(
        `[dynamodb] tables ready (created: ${result.created.length}, existing: ${result.existing.length})`,
      );
      return;
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        await sleep(delayMs);
      }
    }
  }

  throw lastError;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  initLocalTablesWithRetry()
    .then(() => {
      process.exit(0);
    })
    .catch((err) => {
      console.error('Failed to initialize DynamoDB tables:', err);
      process.exit(1);
    });
}
