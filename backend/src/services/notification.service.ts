import { createHash } from 'node:crypto';
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import {
  type DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES, type TableNames } from '../config/dynamodb.js';
import { env } from '../config/env.js';
import { CenterRepository } from '../repositories/center.repository.js';
import { PickupTaskRepository } from '../repositories/pickupTask.repository.js';
import { ShelterRepository } from '../repositories/shelter.repository.js';
import type { AuthenticatedUser } from '../types/auth.js';
import type { OperationRecord, UserRole } from '../types/domain.js';

export type NotificationCategory =
  | 'PICKUP_AVAILABLE'
  | 'PICKUP_CLAIMED'
  | 'PICKUP_COLLECTED'
  | 'PICKUP_DELIVERED'
  | 'ALLOCATION_CONFIRMED'
  | 'INVENTORY_RECEIVED'
  | 'DEMAND_CHANGED'
  | 'REVIEW_REQUIRED';

export interface NotificationItem {
  notificationId: string;
  title: string;
  message: string;
  category: NotificationCategory;
  severity: 'INFO' | 'WARN';
  entityType?: string;
  entityId?: string;
  isRead: boolean;
  createdAt: string;
}

interface NotificationDraft {
  targetPk: string;
  title: string;
  message: string;
  category: NotificationCategory;
  severity: 'INFO' | 'WARN';
}

const NOTIFICATION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

function shortHash(input: string): string {
  return createHash('sha256').update(input).digest('hex').slice(0, 16);
}

export class NotificationService {
  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tables: TableNames = TABLE_NAMES,
    private readonly centerRepo = new CenterRepository(client, tables.centers),
    private readonly shelterRepo = new ShelterRepository(client, tables.shelters),
    private readonly pickupRepo = new PickupTaskRepository(client, tables.pickupTasks),
  ) {}

  /**
   * Idempotently converts an AUDIT record into targeted user/role notifications in OperationsTable.
   * Uses conditional PutCommand so duplicate DynamoDB Stream deliveries never create duplicate alerts.
   */
  async processAuditRecord(audit: OperationRecord): Promise<number> {
    if (audit.recordType !== 'AUDIT' || !audit.action) {
      return 0;
    }

    const drafts = await this.buildDraftsForAudit(audit);
    if (drafts.length === 0) {
      return 0;
    }

    const sourceEventKey = `${audit.pk}#${audit.sk}`;
    const createdAt = audit.createdAt || new Date().toISOString();
    const expiresAt = Math.floor(Date.now() / 1000) + NOTIFICATION_TTL_SECONDS;
    let written = 0;

    for (const draft of drafts) {
      const dedupSuffix = shortHash(`${sourceEventKey}#${draft.targetPk}#${draft.category}`);
      const sk = `${createdAt}#${dedupSuffix}`;
      const notificationId = `${draft.targetPk}|${sk}`;

      try {
        await this.client.send(
          new PutCommand({
            TableName: this.tables.operations,
            Item: {
              pk: draft.targetPk,
              sk,
              recordType: 'NOTIFICATION',
              notificationId,
              title: draft.title,
              message: draft.message,
              category: draft.category,
              severity: draft.severity,
              sourceEventKey,
              ...(audit.entityType ? { entityType: audit.entityType } : {}),
              ...(audit.entityId ? { entityId: audit.entityId } : {}),
              expiresAt,
              createdAt,
            },
            ConditionExpression: 'attribute_not_exists(pk) AND attribute_not_exists(sk)',
          }),
        );
        written += 1;
      } catch (error) {
        if (error instanceof ConditionalCheckFailedException) {
          // Idempotent duplicate delivery: already materialized
          continue;
        }
        throw error;
      }
    }

    return written;
  }

  private async buildDraftsForAudit(audit: OperationRecord): Promise<NotificationDraft[]> {
    const drafts: NotificationDraft[] = [];
    const action = audit.action;
    const after = (audit.afterState ?? {}) as Record<string, unknown>;
    const meta = (audit.metadata ?? {}) as Record<string, unknown>;

    const addRole = (
      role: UserRole,
      title: string,
      message: string,
      category: NotificationCategory,
      severity: 'INFO' | 'WARN' = 'INFO',
    ) => {
      drafts.push({ targetPk: `NOTIF#ROLE#${role}`, title, message, category, severity });
    };

    const addUser = (
      userId: string,
      title: string,
      message: string,
      category: NotificationCategory,
      severity: 'INFO' | 'WARN' = 'INFO',
    ) => {
      drafts.push({ targetPk: `NOTIF#USER#${userId}`, title, message, category, severity });
    };

    if (action === 'ALLOCATION_CONFIRMED') {
      const qty = Number(meta.quantity ?? after.quantity ?? 0);
      const itemType = String(meta.itemType ?? after.itemType ?? 'items');
      const shelterId = String(meta.shelterId ?? after.shelterId ?? '');
      const centerId = String(meta.centerId ?? after.centerId ?? '');

      addRole(
        'VOLUNTEER',
        'New Pickup Available',
        `${qty} ${itemType} ready for pickup (${audit.entityId?.slice(0, 8) ?? ''}).`,
        'PICKUP_AVAILABLE',
      );
      addRole(
        'ADMIN',
        'Allocation Confirmed',
        `Reserved ${qty} ${itemType} for shelter ${shelterId.slice(0, 8)}.`,
        'ALLOCATION_CONFIRMED',
      );

      if (centerId) {
        const center = await this.centerRepo.getById(centerId);
        for (const mgrId of center?.managerIds ?? []) {
          addUser(
            mgrId,
            'Outgoing Pickup Reserved',
            `${qty} ${itemType} reserved at ${center?.name ?? centerId} for pickup.`,
            'ALLOCATION_CONFIRMED',
          );
        }
      }
      if (shelterId) {
        const shelter = await this.shelterRepo.getById(shelterId);
        for (const coordId of shelter?.coordinatorIds ?? []) {
          addUser(
            coordId,
            'Incoming Allocation Confirmed',
            `${qty} ${itemType} allocated to ${shelter?.name ?? shelterId}.`,
            'ALLOCATION_CONFIRMED',
          );
        }
      }
    } else if (
      action === 'PICKUP_CLAIMED' ||
      action === 'PICKUP_COLLECTED' ||
      action === 'PICKUP_DELIVERED' ||
      action === 'PICKUP_CANCELLED' ||
      action === 'PICKUP_REASSIGNED' ||
      action === 'REALLOCATION_APPROVED'
    ) {
      const pickup = audit.entityId ? await this.pickupRepo.getById(audit.entityId) : null;
      const qty = pickup?.quantity ?? Number(after.quantity ?? 0);
      const itemType = pickup?.itemType ?? 'items';
      const shortId = audit.entityId?.slice(0, 8) ?? '';

      const center = pickup?.centerId ? await this.centerRepo.getById(pickup.centerId) : null;
      const shelter = pickup?.shelterId ? await this.shelterRepo.getById(pickup.shelterId) : null;

      if (action === 'PICKUP_CLAIMED') {
        const msg = `Volunteer ${audit.actorId} claimed pickup ${shortId} (${qty} ${itemType}).`;
        addRole('ADMIN', 'Pickup Claimed', msg, 'PICKUP_CLAIMED');
        for (const mgrId of center?.managerIds ?? []) {
          addUser(mgrId, 'Pickup Claimed', msg, 'PICKUP_CLAIMED');
        }
      } else if (action === 'PICKUP_COLLECTED') {
        const msg = `${qty} ${itemType} collected from ${center?.name ?? 'center'} and now in transit.`;
        addRole('ADMIN', 'Pickup Collected', msg, 'PICKUP_COLLECTED');
        for (const mgrId of center?.managerIds ?? []) {
          addUser(mgrId, 'Pickup Collected', msg, 'PICKUP_COLLECTED');
        }
        for (const coordId of shelter?.coordinatorIds ?? []) {
          addUser(coordId, 'Delivery In Transit', msg, 'PICKUP_COLLECTED');
        }
      } else if (action === 'PICKUP_DELIVERED') {
        const msg = `${qty} ${itemType} delivered to ${shelter?.name ?? 'shelter'} (${shortId}).`;
        addRole('ADMIN', 'Pickup Delivered', msg, 'PICKUP_DELIVERED');
        for (const mgrId of center?.managerIds ?? []) {
          addUser(mgrId, 'Delivery Completed', msg, 'PICKUP_DELIVERED');
        }
        for (const coordId of shelter?.coordinatorIds ?? []) {
          addUser(coordId, 'Delivery Received', msg, 'PICKUP_DELIVERED');
        }
      } else {
        const msg = `${action.replace(/_/g, ' ')} on pickup ${shortId}.`;
        addRole('ADMIN', 'Pickup Updated', msg, 'REVIEW_REQUIRED');
        if (pickup?.volunteerId) {
          addUser(pickup.volunteerId, 'Assigned Pickup Updated', msg, 'REVIEW_REQUIRED', 'WARN');
        }
        for (const coordId of shelter?.coordinatorIds ?? []) {
          addUser(coordId, 'Allocation Updated', msg, 'REVIEW_REQUIRED');
        }
      }
    } else if (action === 'DONATION_RECEIVED') {
      const [centerId, itemType] = (audit.entityId ?? '').split('#');
      const qty = Number(meta.quantity ?? 0);
      const center = centerId ? await this.centerRepo.getById(centerId) : null;
      const msg = `${center?.name ?? centerId} received +${qty} ${itemType ?? 'items'}.`;
      addRole('ADMIN', 'Inventory Received', msg, 'INVENTORY_RECEIVED');
      for (const mgrId of center?.managerIds ?? []) {
        addUser(mgrId, 'Donation Recorded', msg, 'INVENTORY_RECEIVED');
      }
    } else if (action === 'DEMAND_UPDATED' || action === 'DEMAND_UPDATED_OVER_ALLOCATED') {
      const [shelterId, itemType] = (audit.entityId ?? '').split('#');
      const shelter = shelterId ? await this.shelterRepo.getById(shelterId) : null;
      const status = String(after.status ?? '');
      const requestedQty = Number(after.requestedQty ?? 0);

      if (action === 'DEMAND_UPDATED_OVER_ALLOCATED') {
        const msg = `${shelter?.name ?? shelterId} is OVER_ALLOCATED on ${itemType} (requested: ${requestedQty}). Review reallocation recommendations.`;
        addRole('ADMIN', 'Reallocation Review Required', msg, 'REVIEW_REQUIRED', 'WARN');
        for (const coordId of shelter?.coordinatorIds ?? []) {
          addUser(coordId, 'Demand Over-Allocated', msg, 'DEMAND_CHANGED', 'WARN');
        }
      } else if (status === 'FULFILLED' || requestedQty > 0) {
        const title = status === 'FULFILLED' ? 'Shelter Demand Fulfilled' : 'Shelter Demand Updated';
        const msg = `${shelter?.name ?? shelterId} ${itemType} demand is ${status || 'updated'} (requested: ${requestedQty}).`;
        addRole('ADMIN', title, msg, 'DEMAND_CHANGED');
        for (const coordId of shelter?.coordinatorIds ?? []) {
          addUser(coordId, title, msg, 'DEMAND_CHANGED');
        }
      }
    }

    return drafts;
  }

  /**
   * Lists user-specific and role-wide notifications with resolved per-user read state.
   */
  async listNotificationsForUser(
    user: AuthenticatedUser,
    limit = 30,
  ): Promise<{ notifications: NotificationItem[]; unreadCount: number }> {
    const [userRes, roleRes, readRes] = await Promise.all([
      this.client.send(
        new QueryCommand({
          TableName: this.tables.operations,
          KeyConditionExpression: 'pk = :pk',
          ExpressionAttributeValues: { ':pk': `NOTIF#USER#${user.userId}` },
          ScanIndexForward: false,
          Limit: limit,
        }),
      ),
      this.client.send(
        new QueryCommand({
          TableName: this.tables.operations,
          KeyConditionExpression: 'pk = :pk',
          ExpressionAttributeValues: { ':pk': `NOTIF#ROLE#${user.role}` },
          ScanIndexForward: false,
          Limit: limit,
        }),
      ),
      this.client.send(
        new QueryCommand({
          TableName: this.tables.operations,
          KeyConditionExpression: 'pk = :pk',
          ExpressionAttributeValues: { ':pk': `NOTIF_READ#${user.userId}` },
        }),
      ),
    ]);

    const readIds = new Set((readRes.Items ?? []).map((item) => String(item.sk)));

    const merged = [...(userRes.Items ?? []), ...(roleRes.Items ?? [])]
      .map((item): NotificationItem => {
        const notificationId = String(item.notificationId ?? `${item.pk}|${item.sk}`);
        return {
          notificationId,
          title: String(item.title ?? 'Notification'),
          message: String(item.message ?? ''),
          category: (item.category as NotificationCategory) ?? 'ALLOCATION_CONFIRMED',
          severity: item.severity === 'WARN' ? 'WARN' : 'INFO',
          ...(typeof item.entityType === 'string' ? { entityType: item.entityType } : {}),
          ...(typeof item.entityId === 'string' ? { entityId: item.entityId } : {}),
          isRead: readIds.has(notificationId),
          createdAt: String(item.createdAt ?? ''),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);

    const unreadCount = merged.filter((n) => !n.isRead).length;
    return { notifications: merged, unreadCount };
  }

  /**
   * Marks one or more notifications as read for the authenticated user.
   */
  async markAsRead(userId: string, notificationIds: string[]): Promise<{ marked: number }> {
    const now = new Date().toISOString();
    const expiresAt = Math.floor(Date.now() / 1000) + NOTIFICATION_TTL_SECONDS;
    const uniqueIds = [...new Set(notificationIds.filter(Boolean))].slice(0, 50);

    await Promise.all(
      uniqueIds.map((id) =>
        this.client.send(
          new PutCommand({
            TableName: this.tables.operations,
            Item: {
              pk: `NOTIF_READ#${userId}`,
              sk: id,
              recordType: 'TX_REF',
              expiresAt,
              createdAt: now,
            },
          }),
        ),
      ),
    );

    return { marked: uniqueIds.length };
  }
}

const defaultNotificationService = new NotificationService();

/**
 * Best-effort local notification dispatch when running outside AWS Lambda DynamoDB Streams.
 */
export async function dispatchLocalAuditNotification(audit: OperationRecord): Promise<void> {
  if (!env.DYNAMODB_ENDPOINT) {
    return;
  }
  try {
    await defaultNotificationService.processAuditRecord(audit);
  } catch (err) {
    if (env.NODE_ENV !== 'test') {
      console.warn('Local notification dispatch warning:', err);
    }
  }
}
