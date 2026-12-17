import type { Request, Response } from 'express';
import { getIdempotencyKey } from '../middleware/auth.middleware.js';
import { AllocationService } from '../services/allocation.service.js';
import type { ItemType } from '../types/domain.js';
import type { ConfirmAllocationInput } from '../validators/allocation.validator.js';

const allocationService = new AllocationService();

export async function getAllocationSuggestions(req: Request, res: Response): Promise<void> {
  const region = typeof req.query.region === 'string' && req.query.region ? req.query.region : 'default';
  const itemType = typeof req.query.itemType === 'string' ? (req.query.itemType as ItemType) : undefined;
  const suggestions = await allocationService.getSuggestions(region, itemType);
  res.status(200).json({ suggestions });
}

export async function confirmAllocation(req: Request, res: Response): Promise<void> {
  const idempotencyKey = getIdempotencyKey(req);
  const result = await allocationService.confirmAllocation(
    req.body as ConfirmAllocationInput,
    req.user!,
    idempotencyKey,
  );
  res.status(result.statusCode).json(result.body);
}
