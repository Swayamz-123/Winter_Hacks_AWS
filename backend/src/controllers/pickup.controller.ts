import type { Request, Response } from 'express';
import { getIdempotencyKey } from '../middleware/auth.middleware.js';
import { PickupService } from '../services/pickup.service.js';
import { openPickupsQuerySchema } from '../validators/pickup.validator.js';
import type {
  CancelPickupInput,
  ReassignPickupInput,
} from '../validators/pickup.validator.js';

const pickupService = new PickupService();

export async function listOpenPickups(req: Request, res: Response): Promise<void> {
  const parsedQuery = openPickupsQuerySchema.parse(req.query);
  const pickups = await pickupService.listOpenPickups(parsedQuery);
  res.status(200).json({ pickups });
}

export async function listMyAssignments(req: Request, res: Response): Promise<void> {
  const pickups = await pickupService.listVolunteerAssignments(req.user!.userId);
  res.status(200).json({ pickups });
}

export async function listCenterPickups(req: Request, res: Response): Promise<void> {
  const centerId = req.params.centerId as string;
  const pickups = await pickupService.listCenterPickups(centerId, req.user!);
  res.status(200).json({ pickups });
}

export async function getPickup(req: Request, res: Response): Promise<void> {
  const pickupId = req.params.pickupId as string;
  const pickup = await pickupService.getPickup(pickupId);
  res.status(200).json({ pickup });
}

export async function claimPickup(req: Request, res: Response): Promise<void> {
  const pickupId = req.params.pickupId as string;
  const result = await pickupService.claimPickup(
    pickupId,
    req.user!,
    getIdempotencyKey(req),
  );
  res.status(result.statusCode).json(result.body);
}

export async function collectPickup(req: Request, res: Response): Promise<void> {
  const pickupId = req.params.pickupId as string;
  const result = await pickupService.collectPickup(
    pickupId,
    req.user!,
    getIdempotencyKey(req),
  );
  res.status(result.statusCode).json(result.body);
}

export async function deliverPickup(req: Request, res: Response): Promise<void> {
  const pickupId = req.params.pickupId as string;
  const result = await pickupService.deliverPickup(
    pickupId,
    req.user!,
    getIdempotencyKey(req),
  );
  res.status(result.statusCode).json(result.body);
}

export async function cancelPickup(req: Request, res: Response): Promise<void> {
  const pickupId = req.params.pickupId as string;
  const { reason } = (req.body ?? {}) as CancelPickupInput;
  const result = await pickupService.cancelPickup(
    pickupId,
    reason,
    req.user!,
    getIdempotencyKey(req),
  );
  res.status(result.statusCode).json(result.body);
}

export async function reassignPickup(req: Request, res: Response): Promise<void> {
  const pickupId = req.params.pickupId as string;
  const { targetShelterId } = req.body as ReassignPickupInput;
  const result = await pickupService.reassignPickup(
    pickupId,
    targetShelterId,
    req.user!,
    getIdempotencyKey(req),
  );
  res.status(result.statusCode).json(result.body);
}
