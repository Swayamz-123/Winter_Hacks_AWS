import type { Request, Response } from 'express';
import { ShelterService } from '../services/shelter.service.js';
import type {
  AssignCoordinatorsInput,
  CreateShelterInput,
} from '../validators/shelter.validator.js';

const shelterService = new ShelterService();

export async function createShelter(req: Request, res: Response): Promise<void> {
  const shelter = await shelterService.createShelter(req.body as CreateShelterInput, req.user!);
  res.status(201).json({ shelter });
}

export async function listShelters(req: Request, res: Response): Promise<void> {
  const region = typeof req.query.region === 'string' && req.query.region ? req.query.region : 'default';
  const shelters = await shelterService.listShelters(region, req.user?.role);
  res.status(200).json({ shelters });
}

export async function getShelter(req: Request, res: Response): Promise<void> {
  const shelterId = req.params.shelterId as string;
  const details = await shelterService.getShelterDetails(shelterId, req.user!);
  res.status(200).json(details);
}

export async function assignShelterCoordinators(req: Request, res: Response): Promise<void> {
  const shelterId = req.params.shelterId as string;
  const shelter = await shelterService.assignCoordinators(
    shelterId,
    req.body as AssignCoordinatorsInput,
    req.user!,
  );
  res.status(200).json({ shelter });
}
