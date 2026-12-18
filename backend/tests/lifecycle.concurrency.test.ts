import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { InventoryRepository } from '../src/repositories/inventory.repository.js';
import { OperationRepository } from '../src/repositories/operation.repository.js';
import { PickupTaskRepository } from '../src/repositories/pickupTask.repository.js';
import { ShelterDemandRepository } from '../src/repositories/shelterDemand.repository.js';
import { issueDevToken } from '../src/services/auth.service.js';
import { AllocationService } from '../src/services/allocation.service.js';
import { DemandService } from '../src/services/demand.service.js';
import { InventoryService, assertInventoryInvariant } from '../src/services/inventory.service.js';
import { PickupService } from '../src/services/pickup.service.js';
import {
  cleanupTestData,
  createCleanupTracker,
  ensureTestDynamoReady,
} from './helpers/dynamoCleanup.js';

const dynamoAvailable = await ensureTestDynamoReady(env.DYNAMODB_ENDPOINT);

describe.skipIf(!dynamoAvailable)(
  'Phase 3 Complete Lifecycle, Concurrency & Idempotency Suite (DynamoDB Local)',
  () => {
    const app = createApp();
    const tracker = createCleanupTracker();
    const inventoryRepo = new InventoryRepository();
    const demandRepo = new ShelterDemandRepository();
    const pickupRepo = new PickupTaskRepository();
    const operationRepo = new OperationRepository();

    const admin1Token = issueDevToken({ userId: 'admin-p3-1', role: 'ADMIN' });
    const admin2Token = issueDevToken({ userId: 'admin-p3-2', role: 'ADMIN' });
    const mgrToken = issueDevToken({ userId: 'mgr-p3', role: 'CENTER_MANAGER' });
    const coordToken = issueDevToken({ userId: 'coord-p3', role: 'SHELTER_COORDINATOR' });
    const vol1Token = issueDevToken({ userId: 'vol-p3-1', role: 'VOLUNTEER' });
    const vol2Token = issueDevToken({ userId: 'vol-p3-2', role: 'VOLUNTEER' });

    async function setupScenario(opts?: { blankets?: number; demandA?: number; demandB?: number }) {
      const region = `p3-${randomUUID().slice(0, 8)}`;

      const cRes = await request(app)
        .post('/api/v1/centers')
        .set('Authorization', `Bearer ${admin1Token}`)
        .send({
          name: `Center-${region}`,
          address: '100 Main St',
          region,
          latitude: 28.6139,
          longitude: 77.209,
          managerIds: ['mgr-p3'],
        });
      expect(cRes.status).toBe(201);
      const centerId = cRes.body.center.centerId as string;
      tracker.centerIds.push(centerId);

      const sARes = await request(app)
        .post('/api/v1/shelters')
        .set('Authorization', `Bearer ${admin1Token}`)
        .send({
          name: `ShelterA-${region}`,
          address: '200 North Ave',
          region,
          latitude: 28.63,
          longitude: 77.22,
          priority: 1,
          coordinatorIds: ['coord-p3'],
        });
      expect(sARes.status).toBe(201);
      const shelterAId = sARes.body.shelter.shelterId as string;
      tracker.shelterIds.push(shelterAId);

      const sBRes = await request(app)
        .post('/api/v1/shelters')
        .set('Authorization', `Bearer ${admin1Token}`)
        .send({
          name: `ShelterB-${region}`,
          address: '300 South Ave',
          region,
          latitude: 28.59,
          longitude: 77.21,
          priority: 2,
          coordinatorIds: ['coord-p3'],
        });
      expect(sBRes.status).toBe(201);
      const shelterBId = sBRes.body.shelter.shelterId as string;
      tracker.shelterIds.push(shelterBId);

      if (opts?.blankets) {
        const recv = await request(app)
          .post(`/api/v1/centers/${centerId}/inventory/receive`)
          .set('Authorization', `Bearer ${mgrToken}`)
          .send({ itemType: 'BLANKETS', quantity: opts.blankets });
        expect(recv.status).toBe(200);
      }

      if (opts?.demandA !== undefined) {
        const dA = await request(app)
          .put(`/api/v1/shelters/${shelterAId}/demands/BLANKETS`)
          .set('Authorization', `Bearer ${coordToken}`)
          .send({ requestedQty: opts.demandA });
        expect(dA.status).toBe(200);
      }

      if (opts?.demandB !== undefined) {
        const dB = await request(app)
          .put(`/api/v1/shelters/${shelterBId}/demands/BLANKETS`)
          .set('Authorization', `Bearer ${coordToken}`)
          .send({ requestedQty: opts.demandB });
        expect(dB.status).toBe(200);
      }

      return { region, centerId, shelterAId, shelterBId };
    }

    afterAll(async () => {
      await cleanupTestData(tracker);
    }, 30_000);

    it('executes the complete 14-step end-to-end lifecycle and verifies invariants & audits', async () => {
      // 1-2. Admin creates center & shelter
      const { region, centerId, shelterAId } = await setupScenario();

      // 3. Center Manager receives blankets
      const recvRes = await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/receive`)
        .set('Authorization', `Bearer ${mgrToken}`)
        .send({ itemType: 'BLANKETS', quantity: 80, note: 'Winter drive batch' });
      expect(recvRes.status).toBe(200);
      expect(recvRes.body.inventory).toMatchObject({
        totalReceived: 80,
        availableQty: 80,
        reservedQty: 0,
        inTransitQty: 0,
        distributedQty: 0,
        writtenOffQty: 0,
      });

      // 4. Shelter Coordinator submits demand
      const demandRes = await request(app)
        .put(`/api/v1/shelters/${shelterAId}/demands/BLANKETS`)
        .set('Authorization', `Bearer ${coordToken}`)
        .send({ requestedQty: 50 });
      expect(demandRes.status).toBe(200);
      expect(demandRes.body.demand.status).toBe('UNMET');

      // 5. Admin requests allocation suggestions
      const suggRes = await request(app)
        .get(`/api/v1/allocations/suggestions?region=${region}&itemType=BLANKETS`)
        .set('Authorization', `Bearer ${admin1Token}`);
      expect(suggRes.status).toBe(200);
      expect(suggRes.body.suggestions).toHaveLength(1);
      expect(suggRes.body.suggestions[0]).toMatchObject({
        centerId,
        shelterId: shelterAId,
        suggestedQty: 50,
      });

      // 6-7. Admin confirms allocation -> inventory is reserved
      const confirmRes = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${admin1Token}`)
        .send({ centerId, shelterId: shelterAId, itemType: 'BLANKETS', quantity: 50 });
      expect(confirmRes.status).toBe(201);
      const pickupId = confirmRes.body.pickup.pickupId as string;
      tracker.pickupIds.push(pickupId);
      expect(confirmRes.body.pickup.status).toBe('OPEN');

      const invReserved = await inventoryRepo.getByCenterAndItem(centerId, 'BLANKETS');
      expect(invReserved).toMatchObject({ availableQty: 30, reservedQty: 50 });
      assertInventoryInvariant(invReserved!);

      // 8. Volunteer views open pickups
      const openRes = await request(app)
        .get(`/api/v1/pickups/open?region=${region}&itemType=BLANKETS`)
        .set('Authorization', `Bearer ${vol1Token}`);
      expect(openRes.status).toBe(200);
      expect(openRes.body.pickups.some((p: { pickupId: string }) => p.pickupId === pickupId)).toBe(
        true,
      );

      // 9. Volunteer claims pickup
      const claimRes = await request(app)
        .post(`/api/v1/pickups/${pickupId}/claim`)
        .set('Authorization', `Bearer ${vol1Token}`);
      expect(claimRes.status).toBe(200);
      expect(claimRes.body.pickup.status).toBe('CLAIMED');

      // 10. Volunteer collects goods
      const collectRes = await request(app)
        .post(`/api/v1/pickups/${pickupId}/collect`)
        .set('Authorization', `Bearer ${vol1Token}`);
      expect(collectRes.status).toBe(200);
      expect(collectRes.body.pickup.status).toBe('COLLECTED');

      const invInTransit = await inventoryRepo.getByCenterAndItem(centerId, 'BLANKETS');
      expect(invInTransit).toMatchObject({
        availableQty: 30,
        reservedQty: 0,
        inTransitQty: 50,
      });
      assertInventoryInvariant(invInTransit!);

      // Invalid transition check: cannot claim or collect again
      const doubleCollect = await request(app)
        .post(`/api/v1/pickups/${pickupId}/collect`)
        .set('Authorization', `Bearer ${vol1Token}`);
      expect(doubleCollect.status).toBe(409);

      // 11. Volunteer delivers goods
      const deliverRes = await request(app)
        .post(`/api/v1/pickups/${pickupId}/deliver`)
        .set('Authorization', `Bearer ${vol1Token}`);
      expect(deliverRes.status).toBe(200);
      expect(deliverRes.body.pickup.status).toBe('DELIVERED');

      // 12. Inventory counters updated correctly
      const invDelivered = await inventoryRepo.getByCenterAndItem(centerId, 'BLANKETS');
      expect(invDelivered).toMatchObject({
        totalReceived: 80,
        availableQty: 30,
        reservedQty: 0,
        inTransitQty: 0,
        distributedQty: 50,
        writtenOffQty: 0,
      });
      assertInventoryInvariant(invDelivered!);

      // 13. Shelter demand fulfillment updated correctly
      const demandFinal = await demandRepo.getByShelterAndItem(shelterAId, 'BLANKETS');
      expect(demandFinal).toMatchObject({
        requestedQty: 50,
        allocatedQty: 0,
        fulfilledQty: 50,
        status: 'FULFILLED',
      });

      // 14. Audit records created for every mutation
      const pickupAudits = await operationRepo.listAuditByEntity('PICKUP', pickupId);
      const actions = pickupAudits.map((a) => a.action);
      expect(actions).toEqual(
        expect.arrayContaining([
          'ALLOCATION_CONFIRMED',
          'PICKUP_CLAIMED',
          'PICKUP_COLLECTED',
          'PICKUP_DELIVERED',
        ]),
      );
    }, 30_000);

    it('prevents double-allocation when two admins allocate the same stock simultaneously', async () => {
      const { centerId, shelterAId, shelterBId } = await setupScenario({
        blankets: 50,
        demandA: 40,
        demandB: 40,
      });

      // Both admins try to allocate 40 blankets from the 50 available concurrently
      const [res1, res2] = await Promise.all([
        request(app)
          .post('/api/v1/allocations/confirm')
          .set('Authorization', `Bearer ${admin1Token}`)
          .send({ centerId, shelterId: shelterAId, itemType: 'BLANKETS', quantity: 40 }),
        request(app)
          .post('/api/v1/allocations/confirm')
          .set('Authorization', `Bearer ${admin2Token}`)
          .send({ centerId, shelterId: shelterBId, itemType: 'BLANKETS', quantity: 40 }),
      ]);

      const successes = [res1, res2].filter((r) => r.status === 201);
      const conflicts = [res1, res2].filter((r) => r.status === 409);

      expect(successes).toHaveLength(1);
      expect(conflicts).toHaveLength(1);
      tracker.pickupIds.push(successes[0]!.body.pickup.pickupId);

      const inv = await inventoryRepo.getByCenterAndItem(centerId, 'BLANKETS');
      expect(inv).toMatchObject({ availableQty: 10, reservedQty: 40 });
      assertInventoryInvariant(inv!);
    }, 30_000);

    it('prevents double-claiming when two volunteers claim the same pickup simultaneously', async () => {
      const { centerId, shelterAId } = await setupScenario({
        blankets: 30,
        demandA: 30,
      });

      const confirm = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${admin1Token}`)
        .send({ centerId, shelterId: shelterAId, itemType: 'BLANKETS', quantity: 20 });
      expect(confirm.status).toBe(201);
      const pickupId = confirm.body.pickup.pickupId as string;
      tracker.pickupIds.push(pickupId);

      const [c1, c2] = await Promise.all([
        request(app)
          .post(`/api/v1/pickups/${pickupId}/claim`)
          .set('Authorization', `Bearer ${vol1Token}`),
        request(app)
          .post(`/api/v1/pickups/${pickupId}/claim`)
          .set('Authorization', `Bearer ${vol2Token}`),
      ]);

      expect([c1.status, c2.status].sort()).toEqual([200, 409]);
    }, 30_000);

    it('handles duplicate allocation & delivery requests and concurrent retries after timeout idempotently', async () => {
      const { centerId, shelterAId } = await setupScenario({
        blankets: 60,
        demandA: 60,
      });

      const allocKey = `alloc-idem-${randomUUID()}`;
      tracker.operationKeys.push({ pk: `IDEM#admin-p3-1#${allocKey}`, sk: 'META' });

      // Simulate concurrent retry after client timeout (2 identical requests with same Idempotency-Key)
      const [alloc1, alloc2] = await Promise.all([
        request(app)
          .post('/api/v1/allocations/confirm')
          .set('Authorization', `Bearer ${admin1Token}`)
          .set('Idempotency-Key', allocKey)
          .send({ centerId, shelterId: shelterAId, itemType: 'BLANKETS', quantity: 25 }),
        request(app)
          .post('/api/v1/allocations/confirm')
          .set('Authorization', `Bearer ${admin1Token}`)
          .set('Idempotency-Key', allocKey)
          .send({ centerId, shelterId: shelterAId, itemType: 'BLANKETS', quantity: 25 }),
      ]);

      expect(alloc1.status).toBe(201);
      expect(alloc2.status).toBe(201);
      expect(alloc1.body.pickup.pickupId).toBe(alloc2.body.pickup.pickupId);
      const pickupId = alloc1.body.pickup.pickupId as string;
      tracker.pickupIds.push(pickupId);

      // Sequential duplicate allocation confirmation
      const alloc3 = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${admin1Token}`)
        .set('Idempotency-Key', allocKey)
        .send({ centerId, shelterId: shelterAId, itemType: 'BLANKETS', quantity: 25 });
      expect(alloc3.status).toBe(201);
      expect(alloc3.body.pickup.pickupId).toBe(pickupId);

      // Inventory reserved ONLY once (25, not 50 or 75)
      const invAfterAlloc = await inventoryRepo.getByCenterAndItem(centerId, 'BLANKETS');
      expect(invAfterAlloc).toMatchObject({ availableQty: 35, reservedQty: 25 });

      // Claim & collect
      await request(app)
        .post(`/api/v1/pickups/${pickupId}/claim`)
        .set('Authorization', `Bearer ${vol1Token}`);
      await request(app)
        .post(`/api/v1/pickups/${pickupId}/collect`)
        .set('Authorization', `Bearer ${vol1Token}`);

      // Duplicate delivery request with same Idempotency-Key
      const deliverKey = `deliv-idem-${randomUUID()}`;
      tracker.operationKeys.push({ pk: `IDEM#vol-p3-1#${deliverKey}`, sk: 'META' });

      const del1 = await request(app)
        .post(`/api/v1/pickups/${pickupId}/deliver`)
        .set('Authorization', `Bearer ${vol1Token}`)
        .set('Idempotency-Key', deliverKey);
      const del2 = await request(app)
        .post(`/api/v1/pickups/${pickupId}/deliver`)
        .set('Authorization', `Bearer ${vol1Token}`)
        .set('Idempotency-Key', deliverKey);

      expect(del1.status).toBe(200);
      expect(del2.status).toBe(200);
      expect(del1.body.pickup.status).toBe('DELIVERED');
      expect(del2.body.pickup.status).toBe('DELIVERED');

      const invAfterDeliver = await inventoryRepo.getByCenterAndItem(centerId, 'BLANKETS');
      expect(invAfterDeliver).toMatchObject({
        availableQty: 35,
        reservedQty: 0,
        inTransitQty: 0,
        distributedQty: 25,
      });
      assertInventoryInvariant(invAfterDeliver!);
    }, 30_000);

    it('keeps state consistent when admin cancellation races with volunteer claiming', async () => {
      const { centerId, shelterAId } = await setupScenario({
        blankets: 40,
        demandA: 40,
      });

      const confirm = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${admin1Token}`)
        .send({ centerId, shelterId: shelterAId, itemType: 'BLANKETS', quantity: 20 });
      const pickupId = confirm.body.pickup.pickupId as string;
      tracker.pickupIds.push(pickupId);

      const [claimRes, cancelRes] = await Promise.all([
        request(app)
          .post(`/api/v1/pickups/${pickupId}/claim`)
          .set('Authorization', `Bearer ${vol1Token}`),
        request(app)
          .post(`/api/v1/pickups/${pickupId}/cancel`)
          .set('Authorization', `Bearer ${admin1Token}`)
          .send({ reason: 'Race test cancellation' }),
      ]);

      // Either they overlap on version=1 (one 200, one 409) or claim commits before cancel reads (both 200, final CANCELLED)
      const sortedStatuses = [claimRes.status, cancelRes.status].sort();
      expect(
        (sortedStatuses[0] === 200 && sortedStatuses[1] === 409) ||
          (claimRes.status === 200 && cancelRes.status === 200),
      ).toBe(true);

      const finalPickup = await pickupRepo.getById(pickupId);
      const finalInv = await inventoryRepo.getByCenterAndItem(centerId, 'BLANKETS');
      const finalDemand = await demandRepo.getByShelterAndItem(shelterAId, 'BLANKETS');

      if (claimRes.status === 200 && cancelRes.status === 200) {
        expect(finalPickup?.status).toBe('CANCELLED');
      }

      if (finalPickup?.status === 'CANCELLED') {
        expect(finalInv).toMatchObject({ availableQty: 40, reservedQty: 0 });
        expect(finalDemand).toMatchObject({ allocatedQty: 0, status: 'UNMET' });
      } else {
        expect(finalPickup?.status).toBe('CLAIMED');
        expect(finalInv).toMatchObject({ availableQty: 20, reservedQty: 20 });
        expect(finalDemand).toMatchObject({ allocatedQty: 20, status: 'PARTIAL' });
      }
      assertInventoryInvariant(finalInv!);
    }, 30_000);

    it('rejects invalid reassignment targets and collected pickups', async () => {
      const { centerId, shelterAId, shelterBId } = await setupScenario({
        blankets: 50,
        demandA: 30,
        demandB: 10,
      });

      const confirm = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${admin1Token}`)
        .send({ centerId, shelterId: shelterAId, itemType: 'BLANKETS', quantity: 20 });
      const pickupId = confirm.body.pickup.pickupId as string;
      tracker.pickupIds.push(pickupId);

      // Same shelter -> 400
      const sameRes = await request(app)
        .post(`/api/v1/pickups/${pickupId}/reassign`)
        .set('Authorization', `Bearer ${admin1Token}`)
        .send({ targetShelterId: shelterAId });
      expect(sameRes.status).toBe(400);

      // Nonexistent shelter -> 404
      const missingRes = await request(app)
        .post(`/api/v1/pickups/${pickupId}/reassign`)
        .set('Authorization', `Bearer ${admin1Token}`)
        .send({ targetShelterId: 'nonexistent-shelter' });
      expect(missingRes.status).toBe(404);

      // Exceeds target shelter B remaining demand (10 < 20) -> 409
      const exceedsRes = await request(app)
        .post(`/api/v1/pickups/${pickupId}/reassign`)
        .set('Authorization', `Bearer ${admin1Token}`)
        .send({ targetShelterId: shelterBId });
      expect(exceedsRes.status).toBe(409);

      // Claim + collect -> cannot reassign collected pickup -> 409
      await request(app)
        .post(`/api/v1/pickups/${pickupId}/claim`)
        .set('Authorization', `Bearer ${vol1Token}`);
      await request(app)
        .post(`/api/v1/pickups/${pickupId}/collect`)
        .set('Authorization', `Bearer ${vol1Token}`);

      const collectedReassign = await request(app)
        .post(`/api/v1/pickups/${pickupId}/reassign`)
        .set('Authorization', `Bearer ${admin1Token}`)
        .send({ targetShelterId: shelterBId });
      expect(collectedReassign.status).toBe(409);
    }, 30_000);

    it('rejects allocation when shelter demand changes mid-flight', async () => {
      const { centerId, shelterAId } = await setupScenario({
        blankets: 50,
        demandA: 40,
      });

      const allocationService = new AllocationService();
      const demandService = new DemandService();

      // Simulate stale demand snapshot vs concurrent demand update
      // First run confirmAllocation vs upsertDemand in parallel
      const [allocRes, demandRes] = await Promise.all([
        allocationService
          .confirmAllocation(
            { centerId, shelterId: shelterAId, itemType: 'BLANKETS', quantity: 30 },
            { userId: 'admin-p3-1', role: 'ADMIN' },
          )
          .catch((e: { statusCode?: number; code?: string }) => ({ error: e })),
        demandService
          .upsertDemand(
            shelterAId,
            'BLANKETS',
            10,
            { userId: 'coord-p3', role: 'SHELTER_COORDINATOR' },
          )
          .catch((e: { statusCode?: number; code?: string }) => ({ error: e })),
      ]);

      // Either demand updated first (alloc failed 409) or alloc committed first (demand shows OVER_ALLOCATED)
      const inv = await inventoryRepo.getByCenterAndItem(centerId, 'BLANKETS');
      assertInventoryInvariant(inv!);
      if ('body' in allocRes && allocRes.statusCode === 201) {
        tracker.pickupIds.push(allocRes.body.pickup.pickupId);
        expect(inv!.reservedQty).toBe(30);
      } else {
        expect('error' in allocRes && allocRes.error.statusCode).toBe(409);
        expect(inv!.reservedQty).toBe(0);
      }
      expect('error' in demandRes ? demandRes.error.statusCode : demandRes.statusCode).toBeDefined();
    }, 30_000);

    it('rejects concurrent inventory updates with version conflict', async () => {
      const { centerId } = await setupScenario({ blankets: 20 });
      const inventoryService = new InventoryService();
      const pickupService = new PickupService();
      expect(pickupService).toBeDefined();

      const results = await Promise.allSettled([
        inventoryService.receiveDonation(
          centerId,
          { itemType: 'BLANKETS', quantity: 10 },
          { userId: 'mgr-p3', role: 'CENTER_MANAGER' },
        ),
        inventoryService.writeOffInventory(
          centerId,
          { itemType: 'BLANKETS', quantity: 5 },
          { userId: 'mgr-p3', role: 'CENTER_MANAGER' },
        ),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      // Because both read version=1 before transacting, at most one succeeds and the other hits version conflict
      expect(fulfilled.length).toBe(1);
      expect(rejected.length).toBe(1);

      const inv = await inventoryRepo.getByCenterAndItem(centerId, 'BLANKETS');
      assertInventoryInvariant(inv!);
      expect(inv!.version).toBe(2);
    }, 30_000);
  },
);
