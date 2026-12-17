import { env } from '../config/env.js';
import type { HealthResponse } from '../types/health.js';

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
