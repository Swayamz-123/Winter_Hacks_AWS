import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { issueDevToken } from '../src/services/auth.service.js';
import {
  cleanupTestData,
  createCleanupTracker,
  ensureTestDynamoReady,
} from './helpers/dynamoCleanup.js';

const dynamoAvailable = await ensureTestDynamoReady(env.DYNAMODB_ENDPOINT);

describe.skipIf(!dynamoAvailable)(
  'Phase 8 Admin Analytics API (DynamoDB Local)',
  () => {
    const app = createApp();
    const tracker = createCleanupTracker();

    const adminToken = issueDevToken({ userId: 'ana-admin', role: 'ADMIN' });
    const mgrToken = issueDevToken({ userId: 'ana-mgr', role: 'CENTER_MANAGER' });
    const coordToken = issueDevToken({ userId: 'ana-coord', role: 'SHELTER_COORDINATOR' });
    const volToken = issueDevToken({ userId: 'ana-vol', role: 'VOLUNTEER' });

    afterAll(async () => {
      await cleanupTestData(tracker);
    }, 30_000);

    it('aggregates real inventory, demand fulfillment, pipeline stats, and filters without scans', async () => {
      const region = `ana-${randomUUID().slice(0, 8)}`;

      const cRes = await request(app)
        .post('/api/v1/centers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Analytics Hub',
          address: '10 Data St',
          region,
          latitude: 28.61,
          longitude: 77.2,
          managerIds: ['ana-mgr'],
        });
      const centerId = cRes.body.center.centerId as string;
      tracker.centerIds.push(centerId);

      const sRes = await request(app)
        .post('/api/v1/shelters')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Analytics Shelter',
          address: '20 Care St',
          region,
          latitude: 28.62,
          longitude: 77.21,
          priority: 1,
          coordinatorIds: ['ana-coord'],
        });
      const shelterId = sRes.body.shelter.shelterId as string;
      tracker.shelterIds.push(shelterId);

      await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/receive`)
        .set('Authorization', `Bearer ${mgrToken}`)
        .send({ itemType: 'BLANKETS', quantity: 100 });
      await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/write-off`)
        .set('Authorization', `Bearer ${mgrToken}`)
        .send({ itemType: 'BLANKETS', quantity: 10 });
      await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/receive`)
        .set('Authorization', `Bearer ${mgrToken}`)
        .send({ itemType: 'JACKETS', quantity: 40 });

      await request(app)
        .put(`/api/v1/shelters/${shelterId}/demands/BLANKETS`)
        .set('Authorization', `Bearer ${coordToken}`)
        .send({ requestedQty: 60 });

      const alloc = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ centerId, shelterId, itemType: 'BLANKETS', quantity: 30 });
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

      // Non-admin cannot view analytics
      const forbidden = await request(app)
        .get(`/api/v1/operations/analytics?region=${region}`)
        .set('Authorization', `Bearer ${volToken}`);
      expect(forbidden.status).toBe(403);

      // Full region analytics
      const res = await request(app)
        .get(`/api/v1/operations/analytics?region=${region}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.summary).toMatchObject({
        totalReceived: 140,
        availableQty: 100,
        reservedQty: 0,
        inTransitQty: 0,
        distributedQty: 30,
        writtenOffQty: 10,
        totalDemandQty: 60,
        fulfilledDemandQty: 30,
        unfulfilledDemandQty: 30,
        fulfillmentPct: 50,
        activePickups: 0,
        completedDeliveries: 1,
        deliveredUnits: 30,
        deliveryCompletionPct: 100,
      });

      // Filtered by itemType=BLANKETS
      const blanketsRes = await request(app)
        .get(`/api/v1/operations/analytics?region=${region}&itemType=BLANKETS`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(blanketsRes.status).toBe(200);
      expect(blanketsRes.body.summary.totalReceived).toBe(100);
      expect(blanketsRes.body.itemBreakdown).toHaveLength(1);
    }, 30_000);
  },
);
