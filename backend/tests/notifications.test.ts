import { randomUUID } from 'node:crypto';
import type { DynamoDBStreamEvent } from 'aws-lambda';
import { DeleteCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { docClient, TABLE_NAMES } from '../src/config/dynamodb.js';
import { env } from '../src/config/env.js';
import { issueDevToken } from '../src/services/auth.service.js';
import { processOperationsStream } from '../src/streamHandler.js';
import {
  cleanupTestData,
  createCleanupTracker,
  ensureTestDynamoReady,
} from './helpers/dynamoCleanup.js';

const dynamoAvailable = await ensureTestDynamoReady(env.DYNAMODB_ENDPOINT);

describe.skipIf(!dynamoAvailable)(
  'Phase 7 Idempotent Stream Consumer & In-App Notifications (DynamoDB Local)',
  () => {
    const app = createApp();
    const tracker = createCleanupTracker();
    const createdNotifPks: string[] = [];

    const adminToken = issueDevToken({ userId: 'notif-admin', role: 'ADMIN' });
    const mgrToken = issueDevToken({ userId: 'notif-mgr', role: 'CENTER_MANAGER' });
    const coordToken = issueDevToken({ userId: 'notif-coord', role: 'SHELTER_COORDINATOR' });
    const volToken = issueDevToken({ userId: 'notif-vol', role: 'VOLUNTEER' });

    afterAll(async () => {
      await cleanupTestData(tracker);
      for (const pk of [...new Set(createdNotifPks)]) {
        const res = await docClient.send(
          new QueryCommand({
            TableName: TABLE_NAMES.operations,
            KeyConditionExpression: 'pk = :pk',
            ExpressionAttributeValues: { ':pk': pk },
          }),
        );
        for (const item of res.Items ?? []) {
          await docClient.send(
            new DeleteCommand({
              TableName: TABLE_NAMES.operations,
              Key: { pk: String(item.pk), sk: String(item.sk) },
            }),
          );
        }
      }
    }, 30_000);

    it('materializes notifications from stream events idempotently without duplicates and supports read state', async () => {
      const uniqueAuditPk = `AUDIT#SHELTER_DEMAND#notif-test-${randomUUID()}#BLANKETS`;
      const uniqueAuditSk = `${new Date().toISOString()}#evt`;
      createdNotifPks.push('NOTIF#ROLE#ADMIN', 'NOTIF_READ#notif-admin');

      const streamEvent: DynamoDBStreamEvent = {
        Records: [
          {
            eventID: 'stream-evt-1',
            eventName: 'INSERT',
            dynamodb: {
              NewImage: {
                pk: { S: uniqueAuditPk },
                sk: { S: uniqueAuditSk },
                recordType: { S: 'AUDIT' },
                action: { S: 'DEMAND_UPDATED_OVER_ALLOCATED' },
                entityType: { S: 'SHELTER_DEMAND' },
                entityId: { S: `missing-shelter-${randomUUID().slice(0, 6)}#BLANKETS` },
                actorId: { S: 'notif-coord' },
                createdAt: { S: new Date().toISOString() },
                afterState: {
                  M: {
                    status: { S: 'OVER_ALLOCATED' },
                    requestedQty: { N: '10' },
                  },
                },
              },
            },
          },
        ],
      };

      // Deliver the exact same stream event twice (simulating at-least-once stream delivery)
      const firstRun = await processOperationsStream(streamEvent);
      const secondRun = await processOperationsStream(streamEvent);

      expect(firstRun.processed).toBe(1);
      expect(firstRun.notificationsWritten).toBe(1);
      expect(firstRun.batchItemFailures).toEqual([]);

      // Second delivery MUST write 0 duplicates
      expect(secondRun.processed).toBe(1);
      expect(secondRun.notificationsWritten).toBe(0);
      expect(secondRun.batchItemFailures).toEqual([]);

      // Admin reads notifications and marks as read
      const listRes = await request(app)
        .get('/api/v1/operations/notifications')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.notifications.length).toBeGreaterThanOrEqual(1);
      const targetNotif = listRes.body.notifications[0];
      expect(targetNotif.isRead).toBe(false);

      const markRes = await request(app)
        .post('/api/v1/operations/notifications/read')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ notificationIds: [targetNotif.notificationId] });
      expect(markRes.status).toBe(200);
      expect(markRes.body.marked).toBe(1);

      const listAfter = await request(app)
        .get('/api/v1/operations/notifications')
        .set('Authorization', `Bearer ${adminToken}`);
      const updated = listAfter.body.notifications.find(
        (n: { notificationId: string }) => n.notificationId === targetNotif.notificationId,
      );
      expect(updated.isRead).toBe(true);
    }, 30_000);

    it('dispatches notifications across allocation, claim, collect, and deliver lifecycle', async () => {
      const region = `notif-reg-${randomUUID().slice(0, 8)}`;
      createdNotifPks.push(
        'NOTIF#ROLE#ADMIN',
        'NOTIF#ROLE#VOLUNTEER',
        'NOTIF#USER#notif-mgr',
        'NOTIF#USER#notif-coord',
      );

      const cRes = await request(app)
        .post('/api/v1/centers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Notif Center',
          address: '1 Alert Rd',
          region,
          latitude: 28.61,
          longitude: 77.2,
          managerIds: ['notif-mgr'],
        });
      const centerId = cRes.body.center.centerId as string;
      tracker.centerIds.push(centerId);

      const sRes = await request(app)
        .post('/api/v1/shelters')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Notif Shelter',
          address: '2 Alert Rd',
          region,
          latitude: 28.62,
          longitude: 77.21,
          priority: 1,
          coordinatorIds: ['notif-coord'],
        });
      const shelterId = sRes.body.shelter.shelterId as string;
      tracker.shelterIds.push(shelterId);

      await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/receive`)
        .set('Authorization', `Bearer ${mgrToken}`)
        .send({ itemType: 'JACKETS', quantity: 20 });

      await request(app)
        .put(`/api/v1/shelters/${shelterId}/demands/JACKETS`)
        .set('Authorization', `Bearer ${coordToken}`)
        .send({ requestedQty: 15 });

      const alloc = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ centerId, shelterId, itemType: 'JACKETS', quantity: 15 });
      const pickupId = alloc.body.pickup.pickupId as string;
      tracker.pickupIds.push(pickupId);

      await request(app)
        .post(`/api/v1/pickups/${pickupId}/claim`)
        .set('Authorization', `Bearer ${volToken}`);
      await request(app)
        .post(`/api/v1/pickups/${pickupId}/collect`)
        .set('Authorization', `Bearer ${volToken}`);
      await request(app)
        .post(`/api/v1/pickups/${pickupId}/deliver`)
        .set('Authorization', `Bearer ${volToken}`);

      // Give async local dispatch a tiny tick to finish
      await new Promise((r) => setTimeout(r, 250));

      const volNotifs = await request(app)
        .get('/api/v1/operations/notifications')
        .set('Authorization', `Bearer ${volToken}`);
      expect(volNotifs.status).toBe(200);
      expect(
        volNotifs.body.notifications.some(
          (n: { category: string }) => n.category === 'PICKUP_AVAILABLE',
        ),
      ).toBe(true);

      const coordNotifs = await request(app)
        .get('/api/v1/operations/notifications')
        .set('Authorization', `Bearer ${coordToken}`);
      expect(coordNotifs.status).toBe(200);
      expect(
        coordNotifs.body.notifications.some(
          (n: { category: string }) => n.category === 'PICKUP_DELIVERED',
        ),
      ).toBe(true);
    }, 30_000);
  },
);
