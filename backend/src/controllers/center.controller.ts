import type { Request, Response } from 'express';
import { CenterService } from '../services/center.service.js';
import type { AssignManagersInput, CreateCenterInput } from '../validators/center.validator.js';

const centerService = new CenterService();

export async function createCenter(req: Request, res: Response): Promise<void> {
  const center = await centerService.createCenter(req.body as CreateCenterInput, req.user!);
  res.status(201).json({ center });
}

export async function listCenters(req: Request, res: Response): Promise<void> {
  const region = typeof req.query.region === 'string' && req.query.region ? req.query.region : 'default';
  const centers = await centerService.listCenters(region, req.user?.role);
  res.status(200).json({ centers });
}

export async function getCenter(req: Request, res: Response): Promise<void> {
  const centerId = req.params.centerId as string;
  const details = await centerService.getCenterDetails(centerId, req.user!);
  res.status(200).json(details);
}

export async function assignCenterManagers(req: Request, res: Response): Promise<void> {
  const centerId = req.params.centerId as string;
  const center = await centerService.assignManagers(
    centerId,
    req.body as AssignManagersInput,
    req.user!,
  );
  res.status(200).json({ center });
}
