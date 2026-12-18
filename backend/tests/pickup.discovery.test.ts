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
  'Phase 6 Location-Aware Volunteer Pickup Discovery (DynamoDB Local)',
  () => {
    const app = createApp();
    const tracker = createCleanupTracker();

    const adminToken = issueDevToken({ userId: 'loc-admin', role: 'ADMIN' });
    const mgrToken = issueDevToken({ userId: 'loc-mgr', role: 'CENTER_MANAGER' });
    const coordToken = issueDevToken({ userId: 'loc-coord', role: 'SHELTER_COORDINATOR' });
    const volToken = issueDevToken({ userId: 'loc-vol', role: 'VOLUNTEER' });

    afterAll(async () => {
      await cleanupTestData(tracker);
    }, 30_000);

    it('sorts open pickups by distance, urgency, and availability and filters by maxDistanceKm', async () => {
      const region = `loc-${randomUUID().slice(0, 8)}`;

      const nearCenter = await request(app)
        .post('/api/v1/centers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Near Hub',
          address: '1 Near Rd',
          region,
          latitude: 28.6139,
          longitude: 77.209,
          managerIds: ['loc-mgr'],
        });
      const nearCenterId = nearCenter.body.center.centerId as string;
      tracker.centerIds.push(nearCenterId);

      const farCenter = await request(app)
        .post('/api/v1/centers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Far Hub',
          address: '99 Far Rd',
          region,
          latitude: 28.9,
          longitude: 77.6,
          managerIds: ['loc-mgr'],
        });
      const farCenterId = farCenter.body.center.centerId as string;
      tracker.centerIds.push(farCenterId);

      const urgentShelter = await request(app)
        .post('/api/v1/shelters')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Urgent Shelter',
          address: 'Urgent Way',
          region,
          latitude: 28.88,
          longitude: 77.58,
          priority: 1,
          coordinatorIds: ['loc-coord'],
        });
      const urgentShelterId = urgentShelter.body.shelter.shelterId as string;
      tracker.shelterIds.push(urgentShelterId);

      const normalShelter = await request(app)
        .post('/api/v1/shelters')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Normal Shelter',
          address: 'Normal Way',
          region,
          latitude: 28.62,
          longitude: 77.21,
          priority: 4,
          coordinatorIds: ['loc-coord'],
        });
      const normalShelterId = normalShelter.body.shelter.shelterId as string;
      tracker.shelterIds.push(normalShelterId);

      await request(app)
        .post(`/api/v1/centers/${nearCenterId}/inventory/receive`)
        .set('Authorization', `Bearer ${mgrToken}`)
        .send({ itemType: 'BLANKETS', quantity: 50 });
      await request(app)
        .post(`/api/v1/centers/${farCenterId}/inventory/receive`)
        .set('Authorization', `Bearer ${mgrToken}`)
        .send({ itemType: 'BLANKETS', quantity: 50 });

      await request(app)
        .put(`/api/v1/shelters/${urgentShelterId}/demands/BLANKETS`)
        .set('Authorization', `Bearer ${coordToken}`)
        .send({ requestedQty: 30 });
      await request(app)
        .put(`/api/v1/shelters/${normalShelterId}/demands/BLANKETS`)
        .set('Authorization', `Bearer ${coordToken}`)
        .send({ requestedQty: 30 });

      const pNear = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          centerId: nearCenterId,
          shelterId: normalShelterId,
          itemType: 'BLANKETS',
          quantity: 10,
        });
      tracker.pickupIds.push(pNear.body.pickup.pickupId);

      const pFar = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          centerId: farCenterId,
          shelterId: urgentShelterId,
          itemType: 'BLANKETS',
          quantity: 25,
        });
      tracker.pickupIds.push(pFar.body.pickup.pickupId);

      // Sort by distance from (28.6139, 77.2090) -> nearCenter pickup first
      const byDist = await request(app)
        .get(
          `/api/v1/pickups/open?region=${region}&lat=28.6139&lng=77.2090&sortBy=distance`,
        )
        .set('Authorization', `Bearer ${volToken}`);
      expect(byDist.status).toBe(200);
      expect(byDist.body.pickups[0].centerId).toBe(nearCenterId);
      expect(byDist.body.pickups[0].volunteerDistanceKm).toBe(0);

      // Sort by urgency -> urgentShelter (P1) first
      const byUrgency = await request(app)
        .get(
          `/api/v1/pickups/open?region=${region}&lat=28.6139&lng=77.2090&sortBy=urgency`,
        )
        .set('Authorization', `Bearer ${volToken}`);
      expect(byUrgency.body.pickups[0].shelterId).toBe(urgentShelterId);

      // Sort by availability (bundle qty 25 > 10) -> farCenter pickup first
      const byAvail = await request(app)
        .get(`/api/v1/pickups/open?region=${region}&sortBy=availability`)
        .set('Authorization', `Bearer ${volToken}`);
      expect(byAvail.body.pickups[0].quantity).toBe(25);

      // Filter maxDistanceKm=5 -> only nearCenter pickup remains
      const filtered = await request(app)
        .get(
          `/api/v1/pickups/open?region=${region}&lat=28.6139&lng=77.2090&maxDistanceKm=5`,
        )
        .set('Authorization', `Bearer ${volToken}`);
      expect(filtered.body.pickups).toHaveLength(1);
      expect(filtered.body.pickups[0].centerId).toBe(nearCenterId);
    }, 30_000);
  },
);
