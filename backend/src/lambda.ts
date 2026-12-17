import type { RequestListener } from 'node:http';
import { configure as serverlessExpress } from '@codegenie/serverless-express';
import type { APIGatewayProxyEventV2, Context } from 'aws-lambda';
import { createApp } from './app.js';

type AsyncLambdaHandler = (
  event: APIGatewayProxyEventV2,
  context: Context,
) => Promise<unknown>;

let cachedHandler: AsyncLambdaHandler | undefined;

/**
 * AWS Lambda entrypoint for API Gateway HTTP API (v2) delegating to Express 5.
 * Uses pure async/Promise resolution required by Node.js 24/26 Lambda runtimes.
 */
export async function handler(event: APIGatewayProxyEventV2, context: Context): Promise<unknown> {
  if (!cachedHandler) {
    cachedHandler = serverlessExpress<APIGatewayProxyEventV2, unknown>({
      app: createApp() as unknown as RequestListener,
    }) as unknown as AsyncLambdaHandler;
  }
  return cachedHandler(event, context);
}
