import type { Request, Response } from 'express';
import { getIdempotencyKey } from '../middleware/auth.middleware.js';
import { EvidenceService } from '../services/evidence.service.js';
import { PickupService } from '../services/pickup.service.js';
import { openPickupsQuerySchema } from '../validators/pickup.validator.js';
import type {
  CancelPickupInput,
  ConfirmReceiptInput,
  EvidenceUploadUrlInput,
  ReassignPickupInput,
  RecordEvidenceInput,
} from '../validators/pickup.validator.js';

const pickupService = new PickupService();
const evidenceService = new EvidenceService();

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
  const pickup = await pickupService.getPickup(pickupId, req.user!);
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

export async function confirmDeliveryReceipt(req: Request, res: Response): Promise<void> {
  const pickupId = req.params.pickupId as string;
  const { note } = (req.body ?? {}) as ConfirmReceiptInput;
  const result = await pickupService.confirmDeliveryReceipt(
    pickupId,
    note,
    req.user!,
    getIdempotencyKey(req),
  );
  res.status(result.statusCode).json(result.body);
}

export async function getEvidenceStatus(_req: Request, res: Response): Promise<void> {
  res.status(200).json({ enabled: evidenceService.isConfigured() });
}

export async function createEvidenceUploadUrl(req: Request, res: Response): Promise<void> {
  const pickupId = req.params.pickupId as string;
  const data = await evidenceService.createUploadUrl(
    pickupId,
    req.body as EvidenceUploadUrlInput,
    req.user!,
  );
  res.status(200).json(data);
}

export async function recordEvidenceMetadata(req: Request, res: Response): Promise<void> {
  const pickupId = req.params.pickupId as string;
  const data = await evidenceService.recordEvidenceMetadata(
    pickupId,
    req.body as RecordEvidenceInput,
    req.user!,
  );
  res.status(200).json(data);
}

export async function getEvidenceViewUrl(req: Request, res: Response): Promise<void> {
  const pickupId = req.params.pickupId as string;
  const data = await evidenceService.createViewUrl(pickupId, req.user!);
  res.status(200).json(data);
}
