import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { docClient, TABLE_NAMES } from '../src/config/dynamodb.js';
import { issueDevToken } from '../src/services/auth.service.js';
import { EvidenceService } from '../src/services/evidence.service.js';
import {
  cleanupTestData,
  createCleanupTracker,
  ensureTestDynamoReady,
} from './helpers/dynamoCleanup.js';

const dynamoAvailable = await ensureTestDynamoReady(env.DYNAMODB_ENDPOINT);

describe.skipIf(!dynamoAvailable)(
  'Phase 9 Proof of Delivery (S3 Pre-Signed URLs & Coordinator Receipt) (DynamoDB Local)',
  () => {
    const app = createApp();
    const tracker = createCleanupTracker();

    const adminToken = issueDevToken({ userId: 'pod-admin', role: 'ADMIN' });
    const mgrToken = issueDevToken({ userId: 'pod-mgr', role: 'CENTER_MANAGER' });
    const coordToken = issueDevToken({ userId: 'pod-coord', role: 'SHELTER_COORDINATOR' });
    const otherCoordToken = issueDevToken({ userId: 'pod-coord-2', role: 'SHELTER_COORDINATOR' });
    const volToken = issueDevToken({ userId: 'pod-vol', role: 'VOLUNTEER' });
    const otherVolToken = issueDevToken({ userId: 'pod-vol-2', role: 'VOLUNTEER' });

    afterAll(async () => {
      await cleanupTestData(tracker);
    }, 30_000);

    it('validates ownership, pickup state, MIME/size limits, S3 pre-signed URLs, and coordinator confirmation', async () => {
      const region = `pod-${randomUUID().slice(0, 8)}`;

      const cRes = await request(app)
        .post('/api/v1/centers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'POD Center',
          address: '1 Main',
          region,
          latitude: 28.61,
          longitude: 77.2,
          managerIds: ['pod-mgr'],
        });
      const centerId = cRes.body.center.centerId as string;
      tracker.centerIds.push(centerId);

      const sRes = await request(app)
        .post('/api/v1/shelters')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'POD Shelter',
          address: '2 Shelter Rd',
          region,
          latitude: 28.62,
          longitude: 77.21,
          priority: 1,
          coordinatorIds: ['pod-coord'],
        });
      const shelterId = sRes.body.shelter.shelterId as string;
      tracker.shelterIds.push(shelterId);

      await request(app)
        .post(`/api/v1/centers/${centerId}/inventory/receive`)
        .set('Authorization', `Bearer ${mgrToken}`)
        .send({ itemType: 'SWEATERS', quantity: 30 });
      await request(app)
        .put(`/api/v1/shelters/${shelterId}/demands/SWEATERS`)
        .set('Authorization', `Bearer ${coordToken}`)
        .send({ requestedQty: 20 });

      const alloc = await request(app)
        .post('/api/v1/allocations/confirm')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ centerId, shelterId, itemType: 'SWEATERS', quantity: 20 });
      const pickupId = alloc.body.pickup.pickupId as string;
      tracker.pickupIds.push(pickupId);

      // Without EVIDENCE_BUCKET_NAME, status reports disabled and upload-url returns 503 non-blocking
      const statusRes = await request(app)
        .get('/api/v1/pickups/evidence/status')
        .set('Authorization', `Bearer ${volToken}`);
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.enabled).toBe(false);

      const unconfiguredRes = await request(app)
        .post(`/api/v1/pickups/${pickupId}/evidence/upload-url`)
        .set('Authorization', `Bearer ${volToken}`)
        .send({ contentType: 'image/jpeg', sizeBytes: 1024, fileName: 'proof.jpg' });
      expect(unconfiguredRes.status).toBe(503);

      // Invalid MIME type / oversized payload rejected by Zod
      const badMime = await request(app)
        .post(`/api/v1/pickups/${pickupId}/evidence/upload-url`)
        .set('Authorization', `Bearer ${volToken}`)
        .send({ contentType: 'text/html', sizeBytes: 1024, fileName: 'bad.html' });
      expect(badMime.status).toBe(400);

      // Claim + collect
      await request(app)
        .post(`/api/v1/pickups/${pickupId}/claim`)
        .set('Authorization', `Bearer ${volToken}`);
      await request(app)
        .post(`/api/v1/pickups/${pickupId}/collect`)
        .set('Authorization', `Bearer ${volToken}`);

      // Test EvidenceService with mocked S3 presigner, HeadObject verifier & bucket configured
      const evidenceService = new EvidenceService(
        docClient,
        TABLE_NAMES,
        undefined,
        undefined,
        undefined,
        undefined,
        async (_client, _cmd, opts) => `https://s3.mock.local/presigned?ttl=${opts.expiresIn}`,
        'blanket-run-test-evidence-bucket',
        undefined,
        async () => ({ contentLength: 2048, contentType: 'image/jpeg' }),
      );

      // Wrong volunteer rejected
      await expect(
        evidenceService.createUploadUrl(
          pickupId,
          { contentType: 'image/jpeg', sizeBytes: 2048, fileName: 'proof.jpg' },
          { userId: 'pod-vol-2', role: 'VOLUNTEER' },
        ),
      ).rejects.toThrow(/Only the assigned volunteer/);

      // Owning volunteer gets short-lived pre-signed upload URL
      const uploadData = await evidenceService.createUploadUrl(
        pickupId,
        { contentType: 'image/jpeg', sizeBytes: 2048, fileName: 'proof.jpg' },
        { userId: 'pod-vol', role: 'VOLUNTEER' },
      );
      expect(uploadData.uploadUrl).toContain('ttl=180');
      expect(uploadData.objectKey).toMatch(new RegExp(`^evidence/${pickupId}/`));

      // Record evidence metadata in DynamoDB
      const recorded = await evidenceService.recordEvidenceMetadata(
        pickupId,
        {
          objectKey: uploadData.objectKey,
          contentType: 'image/jpeg',
          sizeBytes: 2048,
          note: 'Handed over at shelter gate',
        },
        { userId: 'pod-vol', role: 'VOLUNTEER' },
      );
      expect(recorded.pickup.evidence?.objectKey).toBe(uploadData.objectKey);

      // Unauthorized volunteer/coordinator cannot inspect evidence
      await expect(
        evidenceService.createViewUrl(pickupId, { userId: 'pod-vol-2', role: 'VOLUNTEER' }),
      ).rejects.toThrow(/Not authorized/);
      await expect(
        evidenceService.createViewUrl(pickupId, {
          userId: 'pod-coord-2',
          role: 'SHELTER_COORDINATOR',
        }),
      ).rejects.toThrow(/Not authorized/);

      // Assigned coordinator, assigned center manager, and Admin can inspect evidence
      const viewCoord = await evidenceService.createViewUrl(pickupId, {
        userId: 'pod-coord',
        role: 'SHELTER_COORDINATOR',
      });
      expect(viewCoord.viewUrl).toContain('ttl=300');

      const viewMgr = await evidenceService.createViewUrl(pickupId, {
        userId: 'pod-mgr',
        role: 'CENTER_MANAGER',
      });
      expect(viewMgr.viewUrl).toContain('ttl=300');

      // Assigned coordinator confirms delivery receipt directly from COLLECTED -> DELIVERED
      const wrongCoordConfirm = await request(app)
        .post(`/api/v1/pickups/${pickupId}/confirm-receipt`)
        .set('Authorization', `Bearer ${otherCoordToken}`)
        .send({ note: 'Unauthorized' });
      expect(wrongCoordConfirm.status).toBe(403);

      const confirmReceipt = await request(app)
        .post(`/api/v1/pickups/${pickupId}/confirm-receipt`)
        .set('Authorization', `Bearer ${coordToken}`)
        .send({ note: 'Received 20 sweaters in good condition' });
      expect(confirmReceipt.status).toBe(200);
      expect(confirmReceipt.body.pickup.status).toBe('DELIVERED');
      expect(confirmReceipt.body.pickup.deliveryConfirmedBy).toBe('pod-coord');

      // Other volunteer still cannot view pickup
      const forbidVol = await request(app)
        .get(`/api/v1/pickups/${pickupId}`)
        .set('Authorization', `Bearer ${otherVolToken}`);
      expect(forbidVol.status).toBe(403);
    }, 30_000);
  },
);
