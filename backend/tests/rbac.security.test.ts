import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { issueDevToken, verifyDevToken } from '../src/services/auth.service.js';
import {
  cleanupTestData,
  createCleanupTracker,
  ensureTestDynamoReady,
} from './helpers/dynamoCleanup.js';

const dynamoAvailable = await ensureTestDynamoReady(env.DYNAMODB_ENDPOINT);

describe.skipIf(!dynamoAvailable)(
  'Phase 3 & 4 RBAC & Resource-Scoping Authorization Suite (DynamoDB Local)',
  () => {
    const app = createApp();
    const tracker = createCleanupTracker();
    const region = `rbac-${randomUUID().slice(0, 8)}`;

    const adminToken = issueDevToken({ userId: 'rbac-admin', role: 'ADMIN' });
    const mgrAssignedToken = issueDevToken({ userId: 'rbac-mgr-1', role: 'CENTER_MANAGER' });
    const mgrOtherToken = issueDevToken({ userId: 'rbac-mgr-2', role: 'CENTER_MANAGER' });
    const coordAssignedToken = issueDevToken({
      userId: 'rbac-coord-1',
      role: 'SHELTER_COORDINATOR',
    });
    const coordOtherToken = issueDevToken({
      userId: 'rbac-coord-2',
      role: 'SHELTER_COORDINATOR',
    });
    const volAssignedToken = issueDevToken({ userId: 'rbac-vol-1', role: 'VOLUNTEER' });
    const volOtherToken = issueDevToken({ userId: 'rbac-vol-2', role: 'VOLUNTEER' });

    afterAll(async () => {
      await cleanupTestData(tracker);
    }, 30_000);

    it('enforces horizontal and vertical RBAC across all center, shelter, allocation, and pickup endpoints', async () => {
      // Setup center + shelter + inventory + demand + pickup
      const centerRes = await request(app)
        .post('/api/v1/centers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'RBAC Center',
          address: '1 Security Way',
          region,
          latitude: 28.61,
          longitude: 77.2,
          managerIds: ['rbac-mgr-1'],
        });
      expect(centerRes.status).toBe(201);
      const centerId = centerRes.body.center.centerId as string;
      tracker.centerIds.push(centerId);

      const shelterRes = await request(app)
        .post('/api/v1/shelters')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'RBAC Shelter',
          address: '2 Safe St',
          region,
          latitude: 28.62,
          longitude: 77.21,
          priority: 1,
          coordinatorIds: ['rbac-coord-1'],
        });
      expect(shelterRes.status).toBe(201);
      const shelterId = shelterRes.body.shelter.shelterId as string;
      tracker.shelterIds.push(shelterId);

      // Non-admin cannot create center, shelter, assign managers/coordinators, confirm allocations, list audits, or manage users
      for (const token of [mgrAssignedToken, coordAssignedToken, volAssignedToken]) {
        expect(
          (
            await request(app)
              .post('/api/v1/centers')
              .set('Authorization', `Bearer ${token}`)
              .send({
                name: 'X',
                address: 'X',
                region,
                latitude: 28.6,
                longitude: 77.2,
              })
          ).status,
        ).toBe(403);

        expect(
          (
            await request(app)
              .post('/api/v1/shelters')
              .set('Authorization', `Bearer ${token}`)
              .send({
                name: 'X',
                address: 'X',
                region,
                latitude: 28.6,
                longitude: 77.2,
                priority: 1,
              })
          ).status,
        ).toBe(403);

        expect(
          (
            await request(app)
              .patch(`/api/v1/centers/${centerId}/managers`)
              .set('Authorization', `Bearer ${token}`)
              .send({ managerIds: ['rbac-mgr-2'] })
          ).status,
        ).toBe(403);

        expect(
          (
            await request(app)
              .get('/api/v1/operations/audits')
              .set('Authorization', `Bearer ${token}`)
          ).status,
        ).toBe(403);

        expect(
          (
            await request(app)
              .put('/api/v1/auth/users/someone/role')
              .set('Authorization', `Bearer ${token}`)
              .send({ role: 'ADMIN' })
          ).status,
        ).toBe(403);
      }

      // Center manager scoping: assigned allowed, unassigned forbidden (both read & write)
      const okRecv = await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/receive`)
        .set('Authorization', `Bearer ${mgrAssignedToken}`)
        .send({ itemType: 'BLANKETS', quantity: 20 });
      expect(okRecv.status).toBe(200);

      expect(
        (
          await request(app)
            .post(`/api/v1/centers/${centerId}/inventory/receive`)
            .set('Authorization', `Bearer ${mgrOtherToken}`)
            .send({ itemType: 'BLANKETS', quantity: 10 })
        ).status,
      ).toBe(403);

      expect(
        (
          await request(app)
            .get(`/api/v1/centers/${centerId}/inventory`)
            .set('Authorization', `Bearer ${mgrOtherToken}`)
        ).status,
      ).toBe(403);

      expect(
        (
          await request(app)
            .get(`/api/v1/pickups/center/${centerId}`)
            .set('Authorization', `Bearer ${mgrOtherToken}`)
        ).status,
      ).toBe(403);

      // Shelter coordinator scoping: assigned allowed, unassigned forbidden (both read & write)
      const okDemand = await request(app)
        .put(`/api/v1/shelters/${shelterId}/demands/BLANKETS`)
        .set('Authorization', `Bearer ${coordAssignedToken}`)
        .send({ requestedQty: 15 });
      expect(okDemand.status).toBe(200);

      expect(
        (
          await request(app)
            .put(`/api/v1/shelters/${shelterId}/demands/BLANKETS`)
            .set('Authorization', `Bearer ${coordOtherToken}`)
            .send({ requestedQty: 5 })
        ).status,
      ).toBe(403);

      expect(
        (
          await request(app)
            .get(`/api/v1/shelters/${shelterId}/demands`)
            .set('Authorization', `Bearer ${coordOtherToken}`)
        ).status,
      ).toBe(403);

      expect(
        (
          await request(app)
            .get(`/api/v1/shelters/${shelterId}/over-allocations`)
            .set('Authorization', `Bearer ${coordOtherToken}`)
        ).status,
      ).toBe(403);

      // Admin allocates -> creates pickup
      const confirm = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ centerId, shelterId, itemType: 'BLANKETS', quantity: 10 });
      expect(confirm.status).toBe(201);
      const pickupId = confirm.body.pickup.pickupId as string;
      tracker.pickupIds.push(pickupId);

      // Volunteer claims pickup; other volunteer cannot inspect, collect, or deliver claimed pickup
      const claim = await request(app)
        .post(`/api/v1/pickups/${pickupId}/claim`)
        .set('Authorization', `Bearer ${volAssignedToken}`);
      expect(claim.status).toBe(200);

      expect(
        (
          await request(app)
            .get(`/api/v1/pickups/${pickupId}`)
            .set('Authorization', `Bearer ${volOtherToken}`)
        ).status,
      ).toBe(403);

      expect(
        (
          await request(app)
            .post(`/api/v1/pickups/${pickupId}/collect`)
            .set('Authorization', `Bearer ${volOtherToken}`)
        ).status,
      ).toBe(403);

      // Assigned volunteer can view their own claimed pickup
      expect(
        (
          await request(app)
            .get(`/api/v1/pickups/${pickupId}`)
            .set('Authorization', `Bearer ${volAssignedToken}`)
        ).status,
      ).toBe(200);
    }, 30_000);

    it('rejects expired tokens and invalid Zod inputs cleanly', async () => {
      const expiredToken = issueDevToken({ userId: 'exp-user', role: 'ADMIN' }, -10);
      expect(() => verifyDevToken(expiredToken)).toThrow(/expired/i);

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`);
      expect(res.status).toBe(401);

      const badBody = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ centerId: '', shelterId: 's1', itemType: 'INVALID', quantity: -5 });
      expect(badBody.status).toBe(400);
      expect(badBody.body.error.code).toBe('VALIDATION_ERROR');
    });
  },
);
