import { randomUUID } from 'node:crypto';
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  type DynamoDBDocumentClient,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { docClient, TABLE_NAMES, type TableNames } from '../config/dynamodb.js';
import { env } from '../config/env.js';
import { AppError } from '../middleware/notFound.middleware.js';
import { CenterRepository } from '../repositories/center.repository.js';
import { PickupTaskRepository } from '../repositories/pickupTask.repository.js';
import { ShelterRepository } from '../repositories/shelter.repository.js';
import { OperationRepository } from '../repositories/operation.repository.js';
import type { AuthenticatedUser } from '../types/auth.js';
import type { DeliveryEvidence, PickupTask } from '../types/domain.js';
import {
  type EvidenceUploadUrlInput,
  MAX_EVIDENCE_BYTES,
  type RecordEvidenceInput,
} from '../validators/pickup.validator.js';
import {
  buildAuditTransactItem,
  executeIdempotentTransaction,
} from './idempotency.service.js';

export type PresignFn = (
  client: S3Client,
  command: PutObjectCommand | GetObjectCommand,
  options: { expiresIn: number },
) => Promise<string>;

export type VerifyObjectFn = (
  bucket: string,
  objectKey: string,
) => Promise<{ contentLength: number; contentType?: string }>;

const UPLOAD_URL_TTL_SECONDS = 180;
const VIEW_URL_TTL_SECONDS = 300;
const UUID_OBJECT_KEY_SEGMENT =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[a-zA-Z0-9._-]+$/i;

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'evidence';
}

export class EvidenceService {
  private readonly verifyObject: VerifyObjectFn;

  constructor(
    private readonly client: DynamoDBDocumentClient = docClient,
    private readonly tables: TableNames = TABLE_NAMES,
    private readonly pickupRepo = new PickupTaskRepository(client, tables.pickupTasks),
    private readonly shelterRepo = new ShelterRepository(client, tables.shelters),
    private readonly operationRepo = new OperationRepository(client, tables.operations),
    private readonly s3Client: S3Client = new S3Client({ region: env.AWS_REGION }),
    private readonly signUrl: PresignFn = getSignedUrl as PresignFn,
    private readonly bucketName: string | undefined = env.EVIDENCE_BUCKET_NAME,
    private readonly centerRepo = new CenterRepository(client, tables.centers),
    verifyObject?: VerifyObjectFn,
  ) {
    this.verifyObject =
      verifyObject ??
      (async (bucket: string, objectKey: string) => {
        try {
          const head = await this.s3Client.send(
            new HeadObjectCommand({ Bucket: bucket, Key: objectKey }),
          );
          return {
            contentLength: head.ContentLength ?? 0,
            contentType: head.ContentType,
          };
        } catch {
          throw new AppError(
            'Evidence file not found in storage; upload the file before recording metadata',
            400,
            'EVIDENCE_OBJECT_MISSING',
          );
        }
      });
  }

  isConfigured(): boolean {
    return Boolean(this.bucketName && this.bucketName.trim().length > 0);
  }

  private ensureBucketConfigured(): string {
    if (!this.bucketName || !this.bucketName.trim()) {
      throw new AppError(
        'Proof of delivery S3 bucket is not configured in this environment; delivery can proceed without photo attachment.',
        503,
        'EVIDENCE_STORAGE_UNAVAILABLE',
      );
    }
    return this.bucketName.trim();
  }

  /**
   * Generates a short-lived S3 pre-signed PUT URL for the assigned volunteer of a COLLECTED pickup.
   */
  async createUploadUrl(
    pickupId: string,
    input: EvidenceUploadUrlInput,
    actor: AuthenticatedUser,
  ): Promise<{
    uploadUrl: string;
    objectKey: string;
    expiresInSeconds: number;
    requiredHeaders: { 'Content-Type': string };
  }> {
    const bucket = this.ensureBucketConfigured();
    const pickup = await this.pickupRepo.getById(pickupId);
    if (!pickup) {
      throw new AppError(`Pickup ${pickupId} not found`, 404, 'PICKUP_NOT_FOUND');
    }

    if (pickup.volunteerId !== actor.userId && actor.role !== 'ADMIN') {
      throw new AppError(
        'Only the assigned volunteer can upload delivery evidence',
        403,
        'FORBIDDEN',
      );
    }

    if (pickup.status !== 'COLLECTED') {
      throw new AppError(
        `Delivery evidence can only be uploaded for COLLECTED pickups (current status: ${pickup.status})`,
        409,
        'INVALID_PICKUP_STATE',
      );
    }

    const safeName = sanitizeFileName(input.fileName);
    const objectKey = `evidence/${pickupId}/${randomUUID()}-${safeName}`;

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ContentType: input.contentType,
      ContentLength: input.sizeBytes,
    });

    const uploadUrl = await this.signUrl(this.s3Client, command, {
      expiresIn: UPLOAD_URL_TTL_SECONDS,
    });

    return {
      uploadUrl,
      objectKey,
      expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
      requiredHeaders: {
        'Content-Type': input.contentType,
      },
    };
  }

  /**
   * Records uploaded S3 evidence metadata onto the PickupTask in DynamoDB + audit trail.
   */
  async recordEvidenceMetadata(
    pickupId: string,
    input: RecordEvidenceInput,
    actor: AuthenticatedUser,
  ): Promise<{ pickup: PickupTask }> {
    const bucket = this.ensureBucketConfigured();
    const pickup = await this.pickupRepo.getById(pickupId);
    if (!pickup) {
      throw new AppError(`Pickup ${pickupId} not found`, 404, 'PICKUP_NOT_FOUND');
    }

    if (pickup.volunteerId !== actor.userId && actor.role !== 'ADMIN') {
      throw new AppError(
        'Only the assigned volunteer can attach delivery evidence',
        403,
        'FORBIDDEN',
      );
    }

    if (pickup.status !== 'COLLECTED' && pickup.status !== 'DELIVERED') {
      throw new AppError(
        `Cannot attach evidence to pickup in status ${pickup.status}`,
        409,
        'INVALID_PICKUP_STATE',
      );
    }

    const expectedPrefix = `evidence/${pickupId}/`;
    const keyRemainder = input.objectKey.slice(expectedPrefix.length);
    if (
      !input.objectKey.startsWith(expectedPrefix) ||
      input.objectKey.includes('..') ||
      !UUID_OBJECT_KEY_SEGMENT.test(keyRemainder)
    ) {
      throw new AppError('Invalid evidence object key for this pickup', 400, 'INVALID_OBJECT_KEY');
    }

    const stored = await this.verifyObject(bucket, input.objectKey);
    if (stored.contentLength <= 0 || stored.contentLength > MAX_EVIDENCE_BYTES) {
      throw new AppError(
        'Uploaded evidence file size is outside the allowed limit (1 B – 5 MB)',
        400,
        'INVALID_EVIDENCE_SIZE',
      );
    }
    if (stored.contentType && stored.contentType !== input.contentType) {
      throw new AppError(
        'Uploaded evidence file type does not match the declared content type',
        400,
        'INVALID_EVIDENCE_TYPE',
      );
    }

    const now = new Date().toISOString();
    const evidence: DeliveryEvidence = {
      objectKey: input.objectKey,
      contentType: stored.contentType ?? input.contentType,
      sizeBytes: stored.contentLength,
      uploadedBy: actor.userId,
      uploadedAt: now,
      ...(input.note ? { note: input.note } : {}),
    };

    const nextPickup: PickupTask = {
      ...pickup,
      evidence,
      updatedAt: now,
      version: pickup.version + 1,
    };

    const transactItems: NonNullable<TransactWriteCommandInput['TransactItems']> = [
      {
        Update: {
          TableName: this.tables.pickupTasks,
          Key: { pickupId },
          UpdateExpression: 'SET evidence = :evidence, updatedAt = :now, version = version + :one',
          ConditionExpression: 'version = :expectedVersion AND (#status = :collected OR #status = :delivered)',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: {
            ':evidence': evidence,
            ':now': now,
            ':one': 1,
            ':expectedVersion': pickup.version,
            ':collected': 'COLLECTED',
            ':delivered': 'DELIVERED',
          },
        },
      },
      buildAuditTransactItem(
        {
          entityType: 'PICKUP',
          entityId: pickupId,
          action: 'DELIVERY_EVIDENCE_ATTACHED',
          actorId: actor.userId,
          actorRole: actor.role,
          afterState: evidence as unknown as Record<string, unknown>,
          createdAt: now,
        },
        this.tables.operations,
      ),
    ];

    const result = await executeIdempotentTransaction<{ pickup: PickupTask }>({
      client: this.client,
      operationRepo: this.operationRepo,
      transactItems,
      actorId: actor.userId,
      idempotencyKey: undefined,
      requestHash: '',
      responseStatus: 200,
      responseBody: { pickup: nextPickup },
      conflictMessage: `Failed to attach evidence to pickup ${pickupId} due to concurrent update`,
    });

    return result.body;
  }

  /**
   * Generates a short-lived pre-signed GET URL so Admin, assigned Shelter Coordinator, or owning Volunteer can inspect evidence.
   */
  async createViewUrl(
    pickupId: string,
    actor: AuthenticatedUser,
  ): Promise<{ viewUrl: string; expiresInSeconds: number; evidence: DeliveryEvidence }> {
    const bucket = this.ensureBucketConfigured();
    const pickup = await this.pickupRepo.getById(pickupId);
    if (!pickup) {
      throw new AppError(`Pickup ${pickupId} not found`, 404, 'PICKUP_NOT_FOUND');
    }

    if (actor.role !== 'ADMIN') {
      if (actor.role === 'VOLUNTEER') {
        if (pickup.volunteerId !== actor.userId) {
          throw new AppError('Not authorized to inspect evidence for this pickup', 403, 'FORBIDDEN');
        }
      } else if (actor.role === 'SHELTER_COORDINATOR') {
        const shelter = await this.shelterRepo.getById(pickup.shelterId);
        if (!shelter || !shelter.coordinatorIds.includes(actor.userId)) {
          throw new AppError('Not authorized to inspect evidence for this shelter', 403, 'FORBIDDEN');
        }
      } else if (actor.role === 'CENTER_MANAGER') {
        const center = await this.centerRepo.getById(pickup.centerId);
        if (!center || !center.managerIds.includes(actor.userId)) {
          throw new AppError('Not authorized to inspect evidence for this center', 403, 'FORBIDDEN');
        }
      } else {
        throw new AppError('Role not permitted to inspect delivery evidence', 403, 'FORBIDDEN');
      }
    }

    if (!pickup.evidence) {
      throw new AppError('No delivery evidence uploaded for this pickup', 404, 'EVIDENCE_NOT_FOUND');
    }

    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: pickup.evidence.objectKey,
      ...(pickup.evidence.contentType === 'application/pdf'
        ? { ResponseContentDisposition: 'attachment' }
        : {}),
    });

    const viewUrl = await this.signUrl(this.s3Client, command, {
      expiresIn: VIEW_URL_TTL_SECONDS,
    });

    return {
      viewUrl,
      expiresInSeconds: VIEW_URL_TTL_SECONDS,
      evidence: pickup.evidence,
    };
  }
}
