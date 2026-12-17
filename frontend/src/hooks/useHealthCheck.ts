import { useQuery } from '@tanstack/react-query';
import { fetchHealthStatus } from '../services/healthService';

/**
 * TanStack Query hook for monitoring backend API health.
 */
export function useHealthCheck() {
  return useQuery({
    queryKey: ['health'],
    queryFn: fetchHealthStatus,
    retry: 1,
  });
}
