import type { Request, Response } from 'express';
import { getIdempotencyKey } from '../middleware/auth.middleware.js';
import { InventoryService } from '../services/inventory.service.js';
import type { InventoryMutationInput } from '../validators/inventory.validator.js';

const inventoryService = new InventoryService();

export async function listCenterInventory(req: Request, res: Response): Promise<void> {
  const centerId = req.params.centerId as string;
  const inventory = await inventoryService.listCenterInventory(centerId, req.user!);
  res.status(200).json({ inventory });
}

export async function receiveDonation(req: Request, res: Response): Promise<void> {
  const centerId = req.params.centerId as string;
  const idempotencyKey = getIdempotencyKey(req);
  const result = await inventoryService.receiveDonation(
    centerId,
    req.body as InventoryMutationInput,
    req.user!,
    idempotencyKey,
  );
  res.status(result.statusCode).json(result.body);
}

export async function writeOffInventory(req: Request, res: Response): Promise<void> {
  const centerId = req.params.centerId as string;
  const idempotencyKey = getIdempotencyKey(req);
  const result = await inventoryService.writeOffInventory(
    centerId,
    req.body as InventoryMutationInput,
    req.user!,
    idempotencyKey,
  );
  res.status(result.statusCode).json(result.body);
}
