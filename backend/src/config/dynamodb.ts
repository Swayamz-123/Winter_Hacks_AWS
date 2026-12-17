import { DynamoDBClient, type DynamoDBClientConfig } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { env, type EnvConfig } from './env.js';

export interface TableNames {
  centers: string;
  shelters: string;
  inventory: string;
  shelterDemand: string;
  pickupTasks: string;
  operations: string;
}

export const TABLE_NAMES: TableNames = {
  centers: env.TABLE_CENTERS,
  shelters: env.TABLE_SHELTERS,
  inventory: env.TABLE_INVENTORY,
  shelterDemand: env.TABLE_SHELTER_DEMAND,
  pickupTasks: env.TABLE_PICKUP_TASKS,
  operations: env.TABLE_OPERATIONS,
};

/**
 * Creates a raw DynamoDBClient configured for either local emulator or AWS cloud.
 */
export function createDynamoDbClient(config: EnvConfig = env): DynamoDBClient {
  const clientConfig: DynamoDBClientConfig = {
    region: config.AWS_REGION,
  };

  if (config.DYNAMODB_ENDPOINT) {
    clientConfig.endpoint = config.DYNAMODB_ENDPOINT;
    clientConfig.credentials = {
      accessKeyId: config.AWS_ACCESS_KEY_ID ?? 'local',
      secretAccessKey: config.AWS_SECRET_ACCESS_KEY ?? 'local',
    };
  }

  return new DynamoDBClient(clientConfig);
}

/**
 * Creates a DynamoDBDocumentClient with clean marshalling defaults.
 */
export function createDocumentClient(rawClient: DynamoDBClient): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(rawClient, {
    marshallOptions: {
      removeUndefinedValues: true,
      convertEmptyValues: false,
    },
    unmarshallOptions: {
      wrapNumbers: false,
    },
  });
}

export const dynamoDbClient = createDynamoDbClient(env);
export const docClient = createDocumentClient(dynamoDbClient);
