import type { Request, Response } from 'express';
import {
  getDatabaseHealthStatus,
  getHealthStatus,
} from '../services/health.service.js';

/**
 * Handles GET /api/v1/health requests.
 */
export function getHealth(_req: Request, res: Response): void {
  const health = getHealthStatus();
  res.status(200).json(health);
}

/**
 * Handles GET /api/v1/health/db requests.
 */
export async function getDatabaseHealth(_req: Request, res: Response): Promise<void> {
  const health = await getDatabaseHealthStatus();
  res.status(200).json(health);
}
