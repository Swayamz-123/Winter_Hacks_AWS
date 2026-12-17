import { apiFetch } from './apiClient';
import type { HealthStatus } from '../types/health';

/**
 * Queries the backend health-check endpoint.
 */
export function fetchHealthStatus(): Promise<HealthStatus> {
  return apiFetch<HealthStatus>('/health');
}
