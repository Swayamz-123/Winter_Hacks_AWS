import type { Request, Response } from 'express';
import { OperationRepository } from '../repositories/operation.repository.js';

const operationRepo = new OperationRepository();

export async function listRecentAudits(req: Request, res: Response): Promise<void> {
  const rawLimit = Number(req.query.limit ?? 50);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 50;
  const audits = await operationRepo.listRecentAudits(limit);
  res.status(200).json({ audits });
}
