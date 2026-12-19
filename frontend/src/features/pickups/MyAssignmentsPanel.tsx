import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, PackageCheck, Truck, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/FeedbackStates';
import { ProofLightboxModal, type ProofLightboxState } from '../../components/ProofLightboxModal';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/ToastContext';
import { ApiError } from '../../services/apiClient';
import { queryKeys } from '../../utils/queryKeys';
import {
  collectPickup,
  createEvidenceUploadUrl,
  deliverPickup,
  getEvidenceStatus,
  getEvidenceViewUrl,
  listMyAssignments,
  recordEvidenceMetadata,
  uploadEvidenceFileToS3,
} from './pickupService';

const ALLOWED_MIME_SET = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const MAX_BYTES = 5 * 1024 * 1024;
const LIFECYCLE_STEPS = ['OPEN', 'CLAIMED', 'COLLECTED', 'DELIVERED'] as const;

function LifecycleStepper({ status }: { status: string }) {
  if (status === 'CANCELLED') {
    return <StatusBadge status="CANCELLED" />;
  }
  const idx = LIFECYCLE_STEPS.indexOf(status as (typeof LIFECYCLE_STEPS)[number]);
  return (
    <div className="stepper" aria-label={`Status: ${status}`}>
      {LIFECYCLE_STEPS.map((step, i) => (
        <div
          key={step}
          className={`stepper-dot ${i < idx ? 'stepper-done' : i === idx ? 'stepper-active' : ''}`}
          title={step}
        >
          <span className="stepper-circle" />
          <span className="stepper-label">{step.slice(0, 4)}</span>
        </div>
      ))}
    </div>
  );
}

export function MyAssignmentsPanel() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [uploadingPickupId, setUploadingPickupId] = useState<string | null>(null);
  const [busyPickupId, setBusyPickupId] = useState<string | null>(null);
  const [proofView, setProofView] = useState<ProofLightboxState | null>(null);
  const fileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});

  const assignmentsQuery = useQuery({
    queryKey: queryKeys.myAssignments,
    queryFn: listMyAssignments,
    refetchInterval: 15_000,
  });

  const evidenceStatusQuery = useQuery({
    queryKey: ['pickups', 'evidence', 'status'],
    queryFn: getEvidenceStatus,
    staleTime: Infinity,
  });

  const collectMutation = useMutation({
    mutationFn: (pickupId: string) => {
      setBusyPickupId(pickupId);
      return collectPickup(pickupId);
    },
    onSuccess: async (res) => {
      pushToast({
        tone: 'success',
        title: 'Collection Confirmed',
        message: `Bundle ${res.pickup.pickupId.slice(0, 8)} moved from reserved to in-transit.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pickups'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['shelters'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
      ]);
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Collection failed',
        message: err instanceof ApiError ? err.message : 'Unable to confirm collection.',
      });
    },
    onSettled: () => setBusyPickupId(null),
  });

  const deliverMutation = useMutation({
    mutationFn: (pickupId: string) => {
      setBusyPickupId(pickupId);
      return deliverPickup(pickupId);
    },
    onSuccess: async (res) => {
      pushToast({
        tone: 'success',
        title: 'Delivery Completed!',
        message: `Delivered ${res.pickup.quantity} ${res.pickup.itemType} safely.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pickups'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['demands'] }),
        queryClient.invalidateQueries({ queryKey: ['shelters'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
      ]);
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Delivery failed',
        message: err instanceof ApiError ? err.message : 'Unable to confirm delivery.',
      });
    },
    onSettled: () => setBusyPickupId(null),
  });

  async function handleFileUpload(pickupId: string, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_MIME_SET.has(file.type)) {
      pushToast({
        tone: 'error',
        message: 'Unsupported file type. Upload JPEG, PNG, WebP, or PDF only.',
      });
      return;
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      pushToast({ tone: 'error', message: 'File size must be between 1 byte and 5 MB.' });
      return;
    }

    setUploadingPickupId(pickupId);
    try {
      const presigned = await createEvidenceUploadUrl(pickupId, {
        contentType: file.type,
        sizeBytes: file.size,
        fileName: file.name,
      });
      await uploadEvidenceFileToS3(presigned.uploadUrl, file, presigned.requiredHeaders);
      await recordEvidenceMetadata(pickupId, {
        objectKey: presigned.objectKey,
        contentType: file.type,
        sizeBytes: file.size,
      });
      pushToast({
        tone: 'success',
        title: 'Proof Uploaded',
        message: `Stored "${file.name}" privately in Amazon S3.`,
      });
      await queryClient.invalidateQueries({ queryKey: ['pickups'] });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Upload failed',
        message:
          err instanceof Error
            ? err.message
            : 'Proof upload failed; you can still confirm delivery.',
      });
    } finally {
      setUploadingPickupId(null);
    }
  }

  async function handleViewProof(
    pickupId: string,
    contentType: string,
    sizeBytes?: number,
    note?: string,
  ) {
    try {
      const res = await getEvidenceViewUrl(pickupId);
      setProofView({ pickupId, viewUrl: res.viewUrl, contentType, sizeBytes, note });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Unable to open proof',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  }

  const assignments = assignmentsQuery.data?.pickups ?? [];
  const s3Enabled = evidenceStatusQuery.data?.enabled ?? false;

  return (
    <section className="card stack-md">
      <div className="card-header">
        <div className="card-title-row">
          <Truck size={18} aria-hidden="true" />
          <h2>My Assigned Pickups</h2>
        </div>
        <span className={`status-badge ${s3Enabled ? 'badge-purple' : 'badge-gray'}`}>
          {s3Enabled ? 'S3 Proof Upload Ready' : 'Proof Optional (Local Mode)'}
        </span>
      </div>

      {assignmentsQuery.isError ? (
        <ErrorState
          title="Unable to load your assignments"
          message={assignmentsQuery.error instanceof Error ? assignmentsQuery.error.message : undefined}
          onRetry={() => void assignmentsQuery.refetch()}
        />
      ) : assignmentsQuery.isLoading ? (
        <SkeletonRows rows={3} />
      ) : assignments.length === 0 ? (
        <EmptyState
          icon={<Truck size={26} />}
          title="No claimed runs yet"
          description="Select an open route on the map above and click Claim to start delivering warmth."
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Route (Hub → Shelter)</th>
                <th scope="col">Bundle</th>
                <th scope="col">Progress</th>
                <th scope="col">Proof (S3)</th>
                <th scope="col">Next Step</th>
              </tr>
            </thead>
            <tbody>
              {assignments.map((p) => {
                const rowBusy =
                  busyPickupId === p.pickupId &&
                  (collectMutation.isPending || deliverMutation.isPending);
                return (
                  <tr key={p.pickupId}>
                    <td>
                      <div>
                        <strong>{p.center?.name ?? p.centerId.slice(0, 8)}</strong> →{' '}
                        <strong>{p.shelter?.name ?? p.shelterId.slice(0, 8)}</strong>
                      </div>
                      <div className="muted-text tabular-nums">
                        {p.distanceKm} km · <code>{p.pickupId.slice(0, 8)}</code>
                      </div>
                    </td>
                    <td className="tabular-nums">
                      <strong>
                        {p.quantity} {p.itemType}
                      </strong>
                    </td>
                    <td>
                      <LifecycleStepper status={p.status} />
                    </td>
                    <td>
                      {p.evidence ? (
                        <button
                          type="button"
                          className="refresh-button"
                          onClick={() =>
                            void handleViewProof(
                              p.pickupId,
                              p.evidence!.contentType,
                              p.evidence!.sizeBytes,
                              p.evidence!.note,
                            )
                          }
                        >
                          <Eye size={13} aria-hidden="true" />
                          <span>View Proof</span>
                        </button>
                      ) : p.status === 'COLLECTED' && s3Enabled ? (
                        <>
                          <input
                            ref={(el) => {
                              fileInputsRef.current[p.pickupId] = el;
                            }}
                            type="file"
                            className="sr-only"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            disabled={uploadingPickupId === p.pickupId}
                            onChange={(e) => void handleFileUpload(p.pickupId, e)}
                          />
                          <button
                            type="button"
                            className="refresh-button"
                            disabled={uploadingPickupId === p.pickupId}
                            onClick={() => fileInputsRef.current[p.pickupId]?.click()}
                          >
                            <Upload size={13} aria-hidden="true" />
                            <span>
                              {uploadingPickupId === p.pickupId ? 'Uploading...' : 'Attach Proof'}
                            </span>
                          </button>
                        </>
                      ) : (
                        <span className="muted-text">—</span>
                      )}
                    </td>
                    <td>
                      {p.status === 'CLAIMED' && (
                        <button
                          type="button"
                          className="primary-button"
                          disabled={collectMutation.isPending || deliverMutation.isPending}
                          onClick={() => collectMutation.mutate(p.pickupId)}
                        >
                          <PackageCheck size={14} aria-hidden="true" />
                          <span>{rowBusy ? 'Saving...' : 'Confirm Collection'}</span>
                        </button>
                      )}
                      {p.status === 'COLLECTED' && (
                        <button
                          type="button"
                          className="secondary-button"
                          disabled={collectMutation.isPending || deliverMutation.isPending}
                          onClick={() => deliverMutation.mutate(p.pickupId)}
                        >
                          <CheckCircle2 size={14} aria-hidden="true" />
                          <span>{rowBusy ? 'Saving...' : 'Confirm Delivery'}</span>
                        </button>
                      )}
                      {p.status === 'DELIVERED' && (
                        <span className="status-badge badge-green">
                          {p.deliveryConfirmedBy ? 'Verified by Shelter' : 'Delivered'}
                        </span>
                      )}
                      {p.status === 'CANCELLED' && <StatusBadge status="CANCELLED" />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ProofLightboxModal proof={proofView} onClose={() => setProofView(null)} />
    </section>
  );
}
