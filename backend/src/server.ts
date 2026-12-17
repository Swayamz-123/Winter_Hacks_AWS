import { createApp } from './app.js';
import { env } from './config/env.js';
import { initLocalTablesWithRetry } from './db/initTables.js';

async function bootstrap(): Promise<void> {
  if (env.DYNAMODB_ENDPOINT) {
    await initLocalTablesWithRetry();
  }

  const app = createApp();

  const server = app.listen(env.PORT, '0.0.0.0', () => {
    console.log(
      `[${env.SERVICE_NAME}] running in ${env.NODE_ENV} mode at http://0.0.0.0:${env.PORT}`,
    );
  });

  function shutdown(signal: string): void {
    console.log(`Received ${signal}. Shutting down gracefully...`);
    server.close(() => {
      process.exit(0);
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((error) => {
  console.error('Failed to start backend server:', error);
  process.exit(1);
});
