import { randomUUID } from 'node:crypto';
import { DescribeTableCommand } from '@aws-sdk/client-dynamodb';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { dynamoDbClient, TABLE_NAMES } from '../src/config/dynamodb.js';
import { env } from '../src/config/env.js';
import { ensureLocalTables } from '../src/db/tables.js';
import { issueDevToken } from '../src/services/auth.service.js';

async function checkDynamoAvailable(): Promise<boolean> {
  try {
    if (env.DYNAMODB_ENDPOINT) {
      await ensureLocalTables(dynamoDbClient, TABLE_NAMES);
      return true;
    }
    await dynamoDbClient.send(
      new DescribeTableCommand({ TableName: TABLE_NAMES.centers }),
    );
    return true;
  } catch {
    return false;
  }
}

const dynamoAvailable = await checkDynamoAvailable();

describe.skipIf(!dynamoAvailable)(
  'Phase 2 End-to-End & 50-Claim Concurrency Suite (DynamoDB Local)',
  () => {
    const app = createApp();
    const region = `test-region-${randomUUID().slice(0, 8)}`;

    const adminToken = issueDevToken({ userId: 'admin-e2e', role: 'ADMIN' });
    const managerToken = issueDevToken({ userId: 'mgr-e2e', role: 'CENTER_MANAGER' });
    const otherManagerToken = issueDevToken({ userId: 'mgr-other', role: 'CENTER_MANAGER' });
    const coordinatorToken = issueDevToken({
      userId: 'coord-e2e',
      role: 'SHELTER_COORDINATOR',
    });

    let centerId = '';
    let shelterAId = '';
    let shelterBId = '';

    beforeAll(async () => {
      const centerRes = await request(app)
        .post('/api/v1/centers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Central Hub',
          address: '10 Relief Road',
          region,
          latitude: 28.6139,
          longitude: 77.209,
          managerIds: ['mgr-e2e'],
        });
      expect(centerRes.status).toBe(201);
      centerId = centerRes.body.center.centerId;

      const shelterARes = await request(app)
        .post('/api/v1/shelters')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'North Shelter',
          address: '20 Winter Lane',
          region,
          latitude: 28.63,
          longitude: 77.22,
          priority: 1,
          coordinatorIds: ['coord-e2e'],
        });
      expect(shelterARes.status).toBe(201);
      shelterAId = shelterARes.body.shelter.shelterId;

      const shelterBRes = await request(app)
        .post('/api/v1/shelters')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'South Shelter',
          address: '45 Warm Ave',
          region,
          latitude: 28.59,
          longitude: 77.21,
          priority: 2,
          coordinatorIds: ['coord-e2e'],
        });
      expect(shelterBRes.status).toBe(201);
      shelterBId = shelterBRes.body.shelter.shelterId;
    }, 30_000);

    it('enforces center manager ownership, inventory invariants, and idempotency', async () => {
      const forbiddenRes = await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/receive`)
        .set('Authorization', `Bearer ${otherManagerToken}`)
        .send({ itemType: 'BLANKETS', quantity: 50 });
      expect(forbiddenRes.status).toBe(403);

      const idemKey = `recv-${randomUUID()}`;
      const recv1 = await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/receive`)
        .set('Authorization', `Bearer ${managerToken}`)
        .set('Idempotency-Key', idemKey)
        .send({ itemType: 'BLANKETS', quantity: 100 });
      expect(recv1.status).toBe(200);
      expect(recv1.body.inventory.totalReceived).toBe(100);
      expect(recv1.body.inventory.availableQty).toBe(100);

      // Duplicate request with same Idempotency-Key returns same state without double-counting
      const recvReplay = await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/receive`)
        .set('Authorization', `Bearer ${managerToken}`)
        .set('Idempotency-Key', idemKey)
        .send({ itemType: 'BLANKETS', quantity: 100 });
      expect(recvReplay.status).toBe(200);
      expect(recvReplay.body.inventory.totalReceived).toBe(100);

      // Reusing Idempotency-Key with different payload is rejected
      const recvMismatch = await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/receive`)
        .set('Authorization', `Bearer ${managerToken}`)
        .set('Idempotency-Key', idemKey)
        .send({ itemType: 'BLANKETS', quantity: 50 });
      expect(recvMismatch.status).toBe(409);

      // Write off 10 blankets -> totalReceived=100, available=90, writtenOff=10
      const writeOff = await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/write-off`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ itemType: 'BLANKETS', quantity: 10, note: 'Damaged in rain' });
      expect(writeOff.status).toBe(200);
      expect(writeOff.body.inventory.availableQty).toBe(90);
      expect(writeOff.body.inventory.writtenOffQty).toBe(10);

      // Cannot write off more than availableQty
      const overWriteOff = await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/write-off`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ itemType: 'BLANKETS', quantity: 95 });
      expect(overWriteOff.status).toBe(409);
    }, 30_000);

    it('handles suggestions, allocation confirmation, 50 simultaneous volunteer claims, and lifecycle', async () => {
      // Register demand at Shelter A (60) and Shelter B (50)
      const dA = await request(app)
        .put(`/api/v1/shelters/${shelterAId}/demands/BLANKETS`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ requestedQty: 60 });
      expect(dA.status).toBe(200);

      const dB = await request(app)
        .put(`/api/v1/shelters/${shelterBId}/demands/BLANKETS`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ requestedQty: 50 });
      expect(dB.status).toBe(200);

      // Suggestions must NOT reserve inventory
      const suggestRes = await request(app)
        .get(`/api/v1/allocations/suggestions?region=${region}&itemType=BLANKETS`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(suggestRes.status).toBe(200);
      expect(suggestRes.body.suggestions.length).toBeGreaterThanOrEqual(2);
      expect(suggestRes.body.suggestions[0].shelterId).toBe(shelterAId);

      const invBefore = await request(app)
        .get(`/api/v1/centers/${centerId}/inventory`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(invBefore.body.inventory[0].reservedQty).toBe(0);

      // Confirm allocation of 25 blankets for Shelter A -> creates OPEN pickup
      const confirmRes = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          centerId,
          shelterId: shelterAId,
          itemType: 'BLANKETS',
          quantity: 25,
        });
      expect(confirmRes.status).toBe(201);
      const pickupId = confirmRes.body.pickup.pickupId as string;
      expect(confirmRes.body.pickup.status).toBe('OPEN');

      // CRITICAL CONCURRENCY TEST: 50 simultaneous volunteer claims on the same OPEN pickup
      const volunteerTokens = Array.from({ length: 50 }, (_, idx) =>
        issueDevToken({ userId: `vol-race-${idx}`, role: 'VOLUNTEER' }),
      );

      const claimResponses = await Promise.all(
        volunteerTokens.map((token) =>
          request(app)
            .post(`/api/v1/pickups/${pickupId}/claim`)
            .set('Authorization', `Bearer ${token}`),
        ),
      );

      const successes = claimResponses.filter((r) => r.status === 200);
      const conflicts = claimResponses.filter((r) => r.status === 409);

      expect(successes).toHaveLength(1);
      expect(conflicts).toHaveLength(49);

      const winnerId = successes[0]!.body.pickup.volunteerId as string;
      const winnerToken = issueDevToken({ userId: winnerId, role: 'VOLUNTEER' });
      const loserToken = issueDevToken({ userId: 'vol-other-loser', role: 'VOLUNTEER' });

      // Non-assigned volunteer cannot collect
      const wrongVolCollect = await request(app)
        .post(`/api/v1/pickups/${pickupId}/collect`)
        .set('Authorization', `Bearer ${loserToken}`);
      expect(wrongVolCollect.status).toBe(403);

      // Assigned volunteer collects -> reservedQty moves to inTransitQty
      const collectRes = await request(app)
        .post(`/api/v1/pickups/${pickupId}/collect`)
        .set('Authorization', `Bearer ${winnerToken}`);
      expect(collectRes.status).toBe(200);
      expect(collectRes.body.pickup.status).toBe('COLLECTED');

      // Collected (in-transit) pickup CANNOT be cancelled
      const cancelCollected = await request(app)
        .post(`/api/v1/pickups/${pickupId}/cancel`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Should fail' });
      expect(cancelCollected.status).toBe(409);

      // Assigned volunteer delivers -> inTransitQty moves to distributedQty
      const deliverRes = await request(app)
        .post(`/api/v1/pickups/${pickupId}/deliver`)
        .set('Authorization', `Bearer ${winnerToken}`);
      expect(deliverRes.status).toBe(200);
      expect(deliverRes.body.pickup.status).toBe('DELIVERED');

      // Verify final inventory invariant: 100 = 65 avail + 0 res + 0 transit + 25 dist + 10 writeOff
      const invAfter = await request(app)
        .get(`/api/v1/centers/${centerId}/inventory`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(invAfter.body.inventory[0]).toMatchObject({
        totalReceived: 100,
        availableQty: 65,
        reservedQty: 0,
        inTransitQty: 0,
        distributedQty: 25,
        writtenOffQty: 10,
      });
    }, 120_000);

    it('detects over-allocation on demand reduction and supports cancellation + reassignment', async () => {
      // Confirm two more OPEN pickups of 15 and 10 blankets for Shelter A (total fulfilled 25 + allocated 25 = 50)
      const p1 = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ centerId, shelterId: shelterAId, itemType: 'BLANKETS', quantity: 15 });
      expect(p1.status).toBe(201);
      const pickup1Id = p1.body.pickup.pickupId as string;

      const p2 = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ centerId, shelterId: shelterAId, itemType: 'BLANKETS', quantity: 10 });
      expect(p2.status).toBe(201);
      const pickup2Id = p2.body.pickup.pickupId as string;

      // Shelter A lowers requestedQty from 60 down to 25 -> 25 fulfilled + 25 allocated = 50 > 25 => OVER_ALLOCATED
      const lowerRes = await request(app)
        .put(`/api/v1/shelters/${shelterAId}/demands/BLANKETS`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ requestedQty: 25 });
      expect(lowerRes.status).toBe(200);
      expect(lowerRes.body.demand.status).toBe('OVER_ALLOCATED');
      expect(lowerRes.body.demand.overAllocatedQty).toBe(25);
      expect(lowerRes.body.affectedPickups.uncollected.length).toBeGreaterThanOrEqual(2);
      expect(lowerRes.body.affectedPickups.collectedOrDelivered.length).toBeGreaterThanOrEqual(1);

      // Reassign pickup1 (15 blankets) from Shelter A to Shelter B
      const reassignRes = await request(app)
        .post(`/api/v1/pickups/${pickup1Id}/reassign`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ targetShelterId: shelterBId });
      expect(reassignRes.status).toBe(200);
      expect(reassignRes.body.pickup.shelterId).toBe(shelterBId);

      // Cancel pickup2 (10 blankets) -> releases reservedQty back to availableQty and clears Shelter A over-allocation
      const cancelRes = await request(app)
        .post(`/api/v1/pickups/${pickup2Id}/cancel`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Shelter A demand reduced' });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.pickup.status).toBe('CANCELLED');

      const demandsA = await request(app)
        .get(`/api/v1/shelters/${shelterAId}/demands`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(demandsA.body.demands[0]).toMatchObject({
        requestedQty: 25,
        allocatedQty: 0,
        fulfilledQty: 25,
        status: 'FULFILLED',
      });

      const invFinal = await request(app)
        .get(`/api/v1/centers/${centerId}/inventory`)
        .set('Authorization', `Bearer ${adminToken}`);
      // 100 = 50 avail (65 - 15 reassigned) + 15 reserved + 0 transit + 25 dist + 10 writeOff
      expect(invFinal.body.inventory[0]).toMatchObject({
        totalReceived: 100,
        availableQty: 50,
        reservedQty: 15,
        inTransitQty: 0,
        distributedQty: 25,
        writtenOffQty: 10,
      });

      const auditsRes = await request(app)
        .get('/api/v1/operations/audits?limit=20')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(auditsRes.status).toBe(200);
      expect(auditsRes.body.audits.length).toBeGreaterThan(0);
    }, 60_000);
  },
);
