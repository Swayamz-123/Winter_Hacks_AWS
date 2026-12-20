import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { PickupTaskRepository } from '../src/repositories/pickupTask.repository.js';
import { ShelterDemandRepository } from '../src/repositories/shelterDemand.repository.js';
import { issueDevToken } from '../src/services/auth.service.js';
import { generateReallocationRecommendations } from '../src/services/reallocation.engine.js';
import type { Center, PickupTask, Shelter, ShelterDemandRecord } from '../src/types/domain.js';
import {
  cleanupTestData,
  createCleanupTracker,
  ensureTestDynamoReady,
} from './helpers/dynamoCleanup.js';

describe('Phase 5 Reallocation Recommendation Engine (Pure Unit)', () => {
  const centers: Center[] = [
    {
      centerId: 'c1',
      name: 'Central Hub',
      address: '10 Main',
      region: 'default',
      latitude: 28.6139,
      longitude: 77.209,
      managerIds: ['m1'],
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const shelters: Shelter[] = [
    {
      shelterId: 'sA',
      name: 'Shelter A',
      address: '1 North',
      region: 'default',
      latitude: 28.63,
      longitude: 77.22,
      priority: 3,
      coordinatorIds: ['coord1'],
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      shelterId: 'sB',
      name: 'Shelter B',
      address: '2 Urgent',
      region: 'default',
      latitude: 28.62,
      longitude: 77.21,
      priority: 1,
      coordinatorIds: ['coord1'],
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  it('recommends reallocating OPEN excess while excluding COLLECTED pickups', () => {
    const demands: ShelterDemandRecord[] = [
      {
        shelterId: 'sA',
        itemType: 'BLANKETS',
        requestedQty: 30,
        allocatedQty: 60,
        fulfilledQty: 0,
        priority: 3,
        status: 'OVER_ALLOCATED',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        shelterId: 'sB',
        itemType: 'BLANKETS',
        requestedQty: 50,
        allocatedQty: 0,
        fulfilledQty: 0,
        priority: 1,
        status: 'UNMET',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const pickups: PickupTask[] = [
      {
        pickupId: 'p-collected',
        region: 'default',
        centerId: 'c1',
        shelterId: 'sA',
        itemType: 'BLANKETS',
        quantity: 20,
        status: 'COLLECTED',
        statusCreatedAt: 'COLLECTED#1#p-collected',
        distanceKm: 2,
        version: 2,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        pickupId: 'p-open',
        region: 'default',
        centerId: 'c1',
        shelterId: 'sA',
        itemType: 'BLANKETS',
        quantity: 40,
        status: 'OPEN',
        statusCreatedAt: 'OPEN#1#p-open',
        distanceKm: 2,
        version: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const recs = generateReallocationRecommendations({ centers, shelters, demands, pickups });
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({
      pickupId: 'p-open',
      sourceShelterId: 'sA',
      targetShelterId: 'sB',
      suggestedQty: 30,
      mode: 'SPLIT_OPEN_PICKUP',
      feasibility: 'HIGH',
    });
  });
});

const dynamoAvailable = await ensureTestDynamoReady(env.DYNAMODB_ENDPOINT);

describe.skipIf(!dynamoAvailable)(
  'Phase 5 Reallocation Approval & Concurrency Suite (DynamoDB Local)',
  () => {
    const app = createApp();
    const tracker = createCleanupTracker();
    const demandRepo = new ShelterDemandRepository();
    const pickupRepo = new PickupTaskRepository();

    const adminToken = issueDevToken({ userId: 'realloc-admin', role: 'ADMIN' });
    const coordToken = issueDevToken({ userId: 'realloc-coord', role: 'SHELTER_COORDINATOR' });
    const mgrToken = issueDevToken({ userId: 'realloc-mgr', role: 'CENTER_MANAGER' });
    const volToken = issueDevToken({ userId: 'realloc-vol', role: 'VOLUNTEER' });

    afterAll(async () => {
      await cleanupTestData(tracker);
    }, 30_000);

    it('recommends, atomically splits OPEN pickup on approval, and rejects concurrent double-reallocation', async () => {
      const region = `realloc-${randomUUID().slice(0, 8)}`;

      const cRes = await request(app)
        .post('/api/v1/centers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Hub',
          address: '1 Main',
          region,
          latitude: 28.6139,
          longitude: 77.209,
          managerIds: ['realloc-mgr'],
        });
      const centerId = cRes.body.center.centerId as string;
      tracker.centerIds.push(centerId);

      const sARes = await request(app)
        .post('/api/v1/shelters')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Shelter A',
          address: 'North',
          region,
          latitude: 28.63,
          longitude: 77.22,
          priority: 2,
          coordinatorIds: ['realloc-coord'],
        });
      const shelterAId = sARes.body.shelter.shelterId as string;
      tracker.shelterIds.push(shelterAId);

      const sBRes = await request(app)
        .post('/api/v1/shelters')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Shelter B',
          address: 'South',
          region,
          latitude: 28.62,
          longitude: 77.21,
          priority: 1,
          coordinatorIds: ['realloc-coord'],
        });
      const shelterBId = sBRes.body.shelter.shelterId as string;
      tracker.shelterIds.push(shelterBId);

      await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/receive`)
        .set('Authorization', `Bearer ${mgrToken}`)
        .send({ itemType: 'BLANKETS', quantity: 100 });

      await request(app)
        .put(`/api/v1/shelters/${shelterAId}/demands/BLANKETS`)
        .set('Authorization', `Bearer ${coordToken}`)
        .send({ requestedQty: 60 });
      await request(app)
        .put(`/api/v1/shelters/${shelterBId}/demands/BLANKETS`)
        .set('Authorization', `Bearer ${coordToken}`)
        .send({ requestedQty: 50 });

      // Confirm 60 blankets to Shelter A
      const alloc = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ centerId, shelterId: shelterAId, itemType: 'BLANKETS', quantity: 60 });
      const pickupId = alloc.body.pickup.pickupId as string;
      tracker.pickupIds.push(pickupId);

      // Shelter A lowers demand to 35 -> excess = 25
      await request(app)
        .put(`/api/v1/shelters/${shelterAId}/demands/BLANKETS`)
        .set('Authorization', `Bearer ${coordToken}`)
        .send({ requestedQty: 35 });

      // Volunteer cannot access reallocation recommendations
      const forbidden = await request(app)
        .get(`/api/v1/allocations/reallocation-recommendations?region=${region}`)
        .set('Authorization', `Bearer ${volToken}`);
      expect(forbidden.status).toBe(403);

      // Admin sees recommendation for 25 blankets
      const recsRes = await request(app)
        .get(`/api/v1/allocations/reallocation-recommendations?region=${region}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(recsRes.status).toBe(200);
      expect(recsRes.body.recommendations).toHaveLength(1);
      expect(recsRes.body.recommendations[0]).toMatchObject({
        pickupId,
        sourceShelterId: shelterAId,
        targetShelterId: shelterBId,
        suggestedQty: 25,
        mode: 'SPLIT_OPEN_PICKUP',
      });

      // Two admins concurrently try to approve reallocating the same pickup -> only 1 succeeds
      const [r1, r2] = await Promise.all([
        request(app)
          .post('/api/v1/allocations/reallocate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ pickupId, targetShelterId: shelterBId, quantity: 25 }),
        request(app)
          .post('/api/v1/allocations/reallocate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ pickupId, targetShelterId: shelterBId, quantity: 25 }),
      ]);

      const ok = [r1, r2].filter((r) => r.status === 200);
      const conflict = [r1, r2].filter((r) => r.status === 409);
      expect(ok).toHaveLength(1);
      expect(conflict).toHaveLength(1);

      const newPickupId = ok[0]!.body.reallocatedPickup.pickupId as string;
      tracker.pickupIds.push(newPickupId);

      // Source pickup reduced to 35, new pickup has 25
      const srcPickup = await pickupRepo.getById(pickupId);
      const dstPickup = await pickupRepo.getById(newPickupId);
      expect(srcPickup?.quantity).toBe(35);
      expect(dstPickup?.quantity).toBe(25);
      expect(dstPickup?.shelterId).toBe(shelterBId);

      // Shelter A demand is now ALLOCATED (35/35 committed, 0 delivered), Shelter B is PARTIAL (25/50)
      const dA = await demandRepo.getByShelterAndItem(shelterAId, 'BLANKETS');
      const dB = await demandRepo.getByShelterAndItem(shelterBId, 'BLANKETS');
      expect(dA).toMatchObject({ allocatedQty: 35, status: 'ALLOCATED' });
      expect(dB).toMatchObject({ allocatedQty: 25, status: 'PARTIAL' });
    }, 30_000);
  },
);
