import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, PackageCheck, Truck, Upload } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { StatusBadge } from '../../components/StatusBadge';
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

export function MyAssignmentsPanel() {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [uploadingPickupId, setUploadingPickupId] = useState<string | null>(null);

  const assignmentsQuery = useQuery({
    queryKey: queryKeys.myAssignments,
    queryFn: listMyAssignments,
    refetchInterval: 12_000,
  });

  const evidenceStatusQuery = useQuery({
    queryKey: ['pickups', 'evidence', 'status'],
    queryFn: getEvidenceStatus,
  });

  const collectMutation = useMutation({
    mutationFn: (pickupId: string) => collectPickup(pickupId),
    onSuccess: async (res) => {
      setFeedback({
        type: 'ok',
        text: `Collected pickup ${res.pickup.pickupId.slice(0, 8)} (now in transit).`,
      });
      await queryClient.invalidateQueries({ queryKey: ['pickups'] });
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Collection confirmation failed',
      });
    },
  });

  const deliverMutation = useMutation({
    mutationFn: (pickupId: string) => deliverPickup(pickupId),
    onSuccess: async (res) => {
      setFeedback({
        type: 'ok',
        text: `Delivered pickup ${res.pickup.pickupId.slice(0, 8)}.`,
      });
      await queryClient.invalidateQueries({ queryKey: ['pickups'] });
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      await queryClient.invalidateQueries({ queryKey: ['demands'] });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Delivery confirmation failed',
      });
    },
  });

  async function handleFileUpload(pickupId: string, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_MIME_SET.has(file.type)) {
      setFeedback({
        type: 'err',
        text: 'Unsupported file type. Upload JPEG, PNG, WebP, or PDF only.',
      });
      return;
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      setFeedback({ type: 'err', text: 'File size must be between 1 byte and 5 MB.' });
      return;
    }

    setFeedback(null);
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
      setFeedback({
        type: 'ok',
        text: `Uploaded delivery proof (${file.name}) for pickup ${pickupId.slice(0, 8)}.`,
      });
      await queryClient.invalidateQueries({ queryKey: ['pickups'] });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Proof upload failed; you can still confirm delivery.',
      });
    } finally {
      setUploadingPickupId(null);
    }
  }

  async function handleViewProof(pickupId: string) {
    try {
      const res = await getEvidenceViewUrl(pickupId);
      window.open(res.viewUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to open proof of delivery',
      });
    }
  }

  const assignments = assignmentsQuery.data?.pickups ?? [];
  const s3Enabled = evidenceStatusQuery.data?.enabled ?? false;

  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-row">
          <Truck size={18} aria-hidden="true" />
          <h2>My Assigned Pickups</h2>
        </div>
        <span className="muted-text">
          S3 Evidence Upload: {s3Enabled ? 'Active' : 'Optional (S3 disabled in local mode)'}
        </span>
      </div>

      {feedback && (
        <div
          className={`status-banner ${feedback.type === 'ok' ? 'status-ok' : 'status-error'}`}
          role="status"
        >
          <span>{feedback.text}</span>
        </div>
      )}

      {assignmentsQuery.isLoading ? (
        <p className="status-text">Loading assignments...</p>
      ) : assignments.length === 0 ? (
        <p className="muted-text">You have not claimed any pickups yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Pickup</th>
                <th>Route (Center → Shelter)</th>
                <th>Item &amp; Qty</th>
                <th>Distance</th>
                <th>Status</th>
                <th>Proof</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {assignments.map((p) => (
                <tr key={p.pickupId}>
                  <td>
                    <code>{p.pickupId.slice(0, 8)}</code>
                  </td>
                  <td>
                    <div>
                      <strong>{p.center?.name ?? p.centerId.slice(0, 8)}</strong> →{' '}
                      <strong>{p.shelter?.name ?? p.shelterId.slice(0, 8)}</strong>
                    </div>
                    {(p.center?.address || p.shelter?.address) && (
                      <div className="muted-text">
                        {p.center?.address ?? ''} → {p.shelter?.address ?? ''}
                      </div>
                    )}
                  </td>
                  <td>
                    <strong>
                      {p.quantity} {p.itemType}
                    </strong>
                  </td>
                  <td>{p.distanceKm} km</td>
                  <td>
                    <StatusBadge status={p.status} />
                  </td>
                  <td>
                    {p.evidence ? (
                      <button
                        type="button"
                        className="refresh-button"
                        onClick={() => void handleViewProof(p.pickupId)}
                      >
                        <Eye size={13} aria-hidden="true" />
                        <span>View Proof</span>
                      </button>
                    ) : p.status === 'COLLECTED' && s3Enabled ? (
                      <label className="refresh-button" style={{ cursor: 'pointer' }}>
                        <Upload size={13} aria-hidden="true" />
                        <span>
                          {uploadingPickupId === p.pickupId ? 'Uploading...' : 'Attach Proof'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          style={{ display: 'none' }}
                          disabled={uploadingPickupId === p.pickupId}
                          onChange={(e) => void handleFileUpload(p.pickupId, e)}
                        />
                      </label>
                    ) : (
                      <span className="muted-text">None</span>
                    )}
                  </td>
                  <td>
                    {p.status === 'CLAIMED' && (
                      <button
                        type="button"
                        className="primary-button"
                        disabled={collectMutation.isPending}
                        onClick={() => {
                          setFeedback(null);
                          collectMutation.mutate(p.pickupId);
                        }}
                      >
                        <PackageCheck size={14} aria-hidden="true" />
                        <span>Confirm Collection</span>
                      </button>
                    )}
                    {p.status === 'COLLECTED' && (
                      <button
                        type="button"
                        className="primary-button"
                        disabled={deliverMutation.isPending}
                        onClick={() => {
                          setFeedback(null);
                          deliverMutation.mutate(p.pickupId);
                        }}
                      >
                        <CheckCircle2 size={14} aria-hidden="true" />
                        <span>Confirm Delivery</span>
                      </button>
                    )}
                    {p.status === 'DELIVERED' && (
                      <span className="muted-text">
                        {p.deliveryConfirmedBy ? 'Verified by Shelter' : 'Delivered'}
                      </span>
                    )}
                    {p.status === 'CANCELLED' && (
                      <span className="muted-text">Cancelled</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
