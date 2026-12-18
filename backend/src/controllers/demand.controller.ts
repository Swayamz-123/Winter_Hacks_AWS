import type { Request, Response } from 'express';
import { getIdempotencyKey } from '../middleware/auth.middleware.js';
import { DemandService } from '../services/demand.service.js';
import type { ItemType } from '../types/domain.js';
import type { UpsertDemandInput } from '../validators/demand.validator.js';

const demandService = new DemandService();

export async function listShelterDemands(req: Request, res: Response): Promise<void> {
  const shelterId = req.params.shelterId as string;
  const demands = await demandService.listShelterDemands(shelterId, req.user!);
  res.status(200).json({ demands });
}

export async function upsertShelterDemand(req: Request, res: Response): Promise<void> {
  const shelterId = req.params.shelterId as string;
  const itemType = req.params.itemType as ItemType;
  const { requestedQty } = req.body as UpsertDemandInput;
  const idempotencyKey = getIdempotencyKey(req);

  const result = await demandService.upsertDemand(
    shelterId,
    itemType,
    requestedQty,
    req.user!,
    idempotencyKey,
  );
  res.status(result.statusCode).json(result.body);
}

export async function getShelterOverAllocations(req: Request, res: Response): Promise<void> {
  const shelterId = req.params.shelterId as string;
  const data = await demandService.getShelterOverAllocations(shelterId, req.user!);
  res.status(200).json(data);
}

export async function listAllOverAllocations(req: Request, res: Response): Promise<void> {
  const region =
    typeof req.query.region === 'string' && req.query.region.trim()
      ? req.query.region.trim()
      : undefined;
  const overAllocatedDemands = await demandService.listAllOverAllocations(region);
  res.status(200).json({ overAllocatedDemands });
}
