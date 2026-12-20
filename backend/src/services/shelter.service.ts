import { randomUUID } from 'node:crypto';
import { AppError } from '../middleware/notFound.middleware.js';
import { OperationRepository } from '../repositories/operation.repository.js';
import { PickupTaskRepository } from '../repositories/pickupTask.repository.js';
import { ShelterRepository } from '../repositories/shelter.repository.js';
import { ShelterDemandRepository } from '../repositories/shelterDemand.repository.js';
import type { AuthenticatedUser } from '../types/auth.js';
import type { PickupTask, Shelter } from '../types/domain.js';
import { type DemandWithMetrics, withDemandMetrics } from './demand.service.js';
import type {
  AssignCoordinatorsInput,
  CreateShelterInput,
} from '../validators/shelter.validator.js';

export class ShelterService {
  constructor(
    private readonly shelterRepo = new ShelterRepository(),
    private readonly demandRepo = new ShelterDemandRepository(),
    private readonly pickupRepo = new PickupTaskRepository(),
    private readonly operationRepo = new OperationRepository(),
  ) {}

  async createShelter(input: CreateShelterInput, actor: AuthenticatedUser): Promise<Shelter> {
    const now = new Date().toISOString();
    const shelter: Shelter = {
      shelterId: randomUUID(),
      name: input.name,
      address: input.address,
      region: input.region,
      latitude: input.latitude,
      longitude: input.longitude,
      priority: input.priority,
      coordinatorIds: [...new Set(input.coordinatorIds)],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    const created = await this.shelterRepo.create(shelter);
    await this.operationRepo.putAuditRecord({
      pk: `AUDIT#SHELTER#${created.shelterId}`,
      sk: `${now}#${randomUUID()}`,
      recordType: 'AUDIT',
      entityType: 'SHELTER',
      entityId: created.shelterId,
      action: 'SHELTER_CREATED',
      actorId: actor.userId,
      actorRole: actor.role,
      afterState: created as unknown as Record<string, unknown>,
      createdAt: now,
    });

    return created;
  }

  async listShelters(region = 'default', viewerRole?: AuthenticatedUser['role']): Promise<Shelter[]> {
    const shelters = await this.shelterRepo.listByRegion(region);
    if (viewerRole === 'VOLUNTEER') {
      return shelters.map((s) => ({ ...s, coordinatorIds: [] }));
    }
    return shelters;
  }

  async getShelterDetails(
    shelterId: string,
    actor?: AuthenticatedUser,
  ): Promise<{
    shelter: Shelter;
    demands: DemandWithMetrics[];
    pickups: PickupTask[];
  }> {
    const shelter = await this.shelterRepo.getById(shelterId);
    if (!shelter) {
      throw new AppError(`Shelter ${shelterId} not found`, 404, 'SHELTER_NOT_FOUND');
    }

    if (
      actor &&
      actor.role !== 'ADMIN' &&
      !(actor.role === 'SHELTER_COORDINATOR' && shelter.coordinatorIds.includes(actor.userId))
    ) {
      throw new AppError(
        `User ${actor.userId} is not authorized to inspect shelter ${shelterId}`,
        403,
        'FORBIDDEN',
      );
    }

    const [demands, pickups] = await Promise.all([
      this.demandRepo.listByShelter(shelterId),
      this.pickupRepo.listByShelter(shelterId),
    ]);

    return {
      shelter,
      demands: demands.map(withDemandMetrics),
      pickups,
    };
  }

  async assignCoordinators(
    shelterId: string,
    input: AssignCoordinatorsInput,
    actor: AuthenticatedUser,
  ): Promise<Shelter> {
    const existing = await this.shelterRepo.getById(shelterId);
    if (!existing) {
      throw new AppError(`Shelter ${shelterId} not found`, 404, 'SHELTER_NOT_FOUND');
    }

    const now = new Date().toISOString();
    const uniqueCoordinators = [...new Set(input.coordinatorIds)];
    const updated = await this.shelterRepo.assignCoordinators(
      shelterId,
      uniqueCoordinators,
      now,
    );

    await this.operationRepo.putAuditRecord({
      pk: `AUDIT#SHELTER#${shelterId}`,
      sk: `${now}#${randomUUID()}`,
      recordType: 'AUDIT',
      entityType: 'SHELTER',
      entityId: shelterId,
      action: 'SHELTER_COORDINATORS_UPDATED',
      actorId: actor.userId,
      actorRole: actor.role,
      beforeState: { coordinatorIds: existing.coordinatorIds },
      afterState: { coordinatorIds: updated.coordinatorIds },
      createdAt: now,
    });

    return updated;
  }
}
