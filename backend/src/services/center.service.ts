import { randomUUID } from 'node:crypto';
import { AppError } from '../middleware/notFound.middleware.js';
import { CenterRepository } from '../repositories/center.repository.js';
import { InventoryRepository } from '../repositories/inventory.repository.js';
import { OperationRepository } from '../repositories/operation.repository.js';
import type { AuthenticatedUser } from '../types/auth.js';
import type { Center, InventoryRecord } from '../types/domain.js';
import type { AssignManagersInput, CreateCenterInput } from '../validators/center.validator.js';

export class CenterService {
  constructor(
    private readonly centerRepo = new CenterRepository(),
    private readonly inventoryRepo = new InventoryRepository(),
    private readonly operationRepo = new OperationRepository(),
  ) {}

  async createCenter(input: CreateCenterInput, actor: AuthenticatedUser): Promise<Center> {
    const now = new Date().toISOString();
    const center: Center = {
      centerId: randomUUID(),
      name: input.name,
      address: input.address,
      region: input.region,
      latitude: input.latitude,
      longitude: input.longitude,
      managerIds: [...new Set(input.managerIds)],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    const created = await this.centerRepo.create(center);
    await this.operationRepo.putAuditRecord({
      pk: `AUDIT#CENTER#${created.centerId}`,
      sk: `${now}#${randomUUID()}`,
      recordType: 'AUDIT',
      entityType: 'CENTER',
      entityId: created.centerId,
      action: 'CENTER_CREATED',
      actorId: actor.userId,
      actorRole: actor.role,
      afterState: created as unknown as Record<string, unknown>,
      createdAt: now,
    });

    return created;
  }

  async listCenters(region = 'default', viewerRole?: AuthenticatedUser['role']): Promise<Center[]> {
    const centers = await this.centerRepo.listByRegion(region);
    if (viewerRole === 'VOLUNTEER') {
      return centers.map((c) => ({ ...c, managerIds: [] }));
    }
    return centers;
  }

  async getCenterDetails(
    centerId: string,
    actor?: AuthenticatedUser,
  ): Promise<{ center: Center; inventory: InventoryRecord[] }> {
    const center = await this.centerRepo.getById(centerId);
    if (!center) {
      throw new AppError(`Center ${centerId} not found`, 404, 'CENTER_NOT_FOUND');
    }

    if (
      actor &&
      actor.role !== 'ADMIN' &&
      !(actor.role === 'CENTER_MANAGER' && center.managerIds.includes(actor.userId))
    ) {
      throw new AppError(
        `User ${actor.userId} is not authorized to inspect center ${centerId}`,
        403,
        'FORBIDDEN',
      );
    }

    const inventory = await this.inventoryRepo.listByCenter(centerId);
    return { center, inventory };
  }

  async assignManagers(
    centerId: string,
    input: AssignManagersInput,
    actor: AuthenticatedUser,
  ): Promise<Center> {
    const existing = await this.centerRepo.getById(centerId);
    if (!existing) {
      throw new AppError(`Center ${centerId} not found`, 404, 'CENTER_NOT_FOUND');
    }

    const now = new Date().toISOString();
    const uniqueManagers = [...new Set(input.managerIds)];
    const updated = await this.centerRepo.assignManagers(centerId, uniqueManagers, now);

    await this.operationRepo.putAuditRecord({
      pk: `AUDIT#CENTER#${centerId}`,
      sk: `${now}#${randomUUID()}`,
      recordType: 'AUDIT',
      entityType: 'CENTER',
      entityId: centerId,
      action: 'CENTER_MANAGERS_UPDATED',
      actorId: actor.userId,
      actorRole: actor.role,
      beforeState: { managerIds: existing.managerIds },
      afterState: { managerIds: updated.managerIds },
      createdAt: now,
    });

    return updated;
  }
}
