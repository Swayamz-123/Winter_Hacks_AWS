import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Eye, Save, Truck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/FeedbackStates';
import { ProofLightboxModal, type ProofLightboxState } from '../../components/ProofLightboxModal';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/ToastContext';
import { UserAvatar } from '../../components/UserAvatar';
import { ApiError } from '../../services/apiClient';
import { ITEM_TYPES, type ItemType } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import { confirmDeliveryReceipt, getEvidenceViewUrl } from '../pickups/pickupService';
import {
  getShelterDetails,
  getShelterOverAllocations,
  upsertShelterDemand,
} from './shelterService';

interface DemandManagerPanelProps {
  shelterId: string;
  shelterName: string;
  canMutate: boolean;
}

export function DemandManagerPanel({
  shelterId,
  shelterName,
  canMutate,
}: DemandManagerPanelProps) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [itemType, setItemType] = useState<ItemType>('BLANKETS');
  const [requestedQty, setRequestedQty] = useState('40');
  const [proofView, setProofView] = useState<ProofLightboxState | null>(null);

  const shelterQuery = useQuery({
    queryKey: queryKeys.shelterDetail(shelterId),
    queryFn: () => getShelterDetails(shelterId),
    enabled: Boolean(shelterId),
    refetchInterval: 15_000,
  });

  const overAllocQuery = useQuery({
    queryKey: queryKeys.shelterOverAllocations(shelterId),
    queryFn: () => getShelterOverAllocations(shelterId),
    enabled: Boolean(shelterId) && canMutate,
  });

  const updateMutation = useMutation({
    mutationFn: ({ cat, qty }: { cat: ItemType; qty: number }) =>
      upsertShelterDemand(shelterId, cat, qty),
    onSuccess: async (res) => {
      const over = res.demand.overAllocatedQty ?? 0;
      pushToast({
        tone: over > 0 ? 'warning' : 'success',
        title: over > 0 ? 'Over-Allocation Triggered' : 'Requirement Saved',
        message:
          over > 0
            ? `${res.demand.itemType} lowered to ${res.demand.requestedQty}. Excess committed: ${over}. Admins have been alerted.`
            : `Updated ${res.demand.itemType} requirement to ${res.demand.requestedQty}.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.shelterDetail(shelterId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.shelterOverAllocations(shelterId) }),
        queryClient.invalidateQueries({ queryKey: ['over-allocations', 'all'] }),
        queryClient.invalidateQueries({ queryKey: ['allocations'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
      ]);
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Failed to update demand',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    },
  });

  const confirmReceiptMutation = useMutation({
    mutationFn: (pickupId: string) =>
      confirmDeliveryReceipt(pickupId, 'Confirmed by shelter coordinator'),
    onSuccess: async (res) => {
      pushToast({
        tone: 'success',
        title: 'Receipt Confirmed',
        message: `Verified delivery for pickup ${res.pickup.pickupId.slice(0, 8)}.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.shelterDetail(shelterId) }),
        queryClient.invalidateQueries({ queryKey: ['pickups'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
      ]);
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Receipt confirmation failed',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    },
  });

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
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const qty = Math.floor(Number(requestedQty));
    if (!Number.isFinite(qty) || qty < 0) {
      pushToast({ tone: 'warning', message: 'Enter a whole number 0 or higher.' });
      return;
    }
    updateMutation.mutate({ cat: itemType, qty });
  }

  const demands = shelterQuery.data?.demands ?? [];
  const pickups = shelterQuery.data?.pickups ?? [];
  const overAllocated = overAllocQuery.data?.overAllocatedDemands ?? [];
  const affected = overAllocQuery.data?.affectedPickups;

  // Live preview warning before lowering requirement below committed stock
  const selectedDemand = demands.find((d) => d.itemType === itemType);
  const parsedQty = Math.floor(Number(requestedQty));
  const committedForSelected = selectedDemand
    ? selectedDemand.allocatedQty + selectedDemand.fulfilledQty
    : 0;
  const previewExcess =
    Number.isFinite(parsedQty) && parsedQty >= 0 && committedForSelected > parsedQty
      ? committedForSelected - parsedQty
      : 0;

  return (
    <div className="stack-md">
      <section className="card stack-md">
        <div className="card-header">
          <div>
            <h2>Shelter Requirements — {shelterName}</h2>
            <p className="muted-text">
              Lowering requested quantities below committed stock alerts administrators without
              silently releasing collected bundles.
            </p>
          </div>
        </div>

        {shelterQuery.isError ? (
          <ErrorState
            title="Unable to load shelter requirements"
            message={shelterQuery.error instanceof Error ? shelterQuery.error.message : undefined}
            onRetry={() => void shelterQuery.refetch()}
          />
        ) : shelterQuery.isLoading ? (
          <SkeletonRows rows={3} />
        ) : demands.length === 0 ? (
          <EmptyState
            icon={<Save size={26} />}
            title="No requirements registered"
            description="Add your shelter's item requirements below so hubs can be matched."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table tabular-nums">
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Progress</th>
                  <th scope="col">Requested</th>
                  <th scope="col">Allocated</th>
                  <th scope="col">Delivered</th>
                  <th scope="col">Remaining</th>
                  <th scope="col">Excess</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {demands.map((d) => {
                  const committed = d.allocatedQty + d.fulfilledQty;
                  // Client-side fallback guarantees columns are never blank even if API omits derived fields
                  const remaining =
                    d.remainingDemand ?? Math.max(0, d.requestedQty - committed);
                  const excess =
                    d.overAllocatedQty ?? Math.max(0, committed - d.requestedQty);
                  const displayStatus =
                    excess > 0
                      ? 'OVER_ALLOCATED'
                      : d.requestedQty > 0 && d.fulfilledQty === d.requestedQty
                        ? 'FULFILLED'
                        : d.requestedQty > 0 && committed === d.requestedQty
                          ? 'ALLOCATED'
                          : committed > 0
                            ? 'PARTIAL'
                            : d.status;
                  const denom = Math.max(1, d.requestedQty);
                  return (
                    <tr key={d.itemType}>
                      <td>
                        <strong>{d.itemType}</strong>
                      </td>
                      <td>
                        <div className="stacked-bar" style={{ minWidth: '86px' }}>
                          <span
                            className="seg-green"
                            style={{ width: `${Math.min(100, (d.fulfilledQty / denom) * 100)}%` }}
                          />
                          <span
                            className="seg-amber"
                            style={{ width: `${Math.min(100, (d.allocatedQty / denom) * 100)}%` }}
                          />
                        </div>
                      </td>
                      <td>{d.requestedQty}</td>
                      <td>{d.allocatedQty}</td>
                      <td className="text-success">{d.fulfilledQty}</td>
                      <td>{remaining}</td>
                      <td>
                        {excess > 0 ? <strong className="text-danger">{excess}</strong> : 0}
                      </td>
                      <td>
                        <StatusBadge status={displayStatus} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {canMutate && (
          <form onSubmit={handleSubmit} className="inline-form">
            <div className="form-grid">
              <label className="field">
                <span>Item Category</span>
                <select
                  value={itemType}
                  onChange={(e) => setItemType(e.target.value as ItemType)}
                >
                  {ITEM_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Requested Quantity</span>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  step={1}
                  required
                  value={requestedQty}
                  onChange={(e) => setRequestedQty(e.target.value)}
                />
              </label>
            </div>

            {previewExcess > 0 && (
              <div className="status-banner status-warning" role="alert">
                <AlertTriangle size={16} aria-hidden="true" />
                <span>
                  Lowering <strong>{itemType}</strong> to <strong>{parsedQty}</strong> puts you{' '}
                  <strong>{previewExcess} unit(s)</strong> over-allocated ({committedForSelected}{' '}
                  already committed). Uncollected bundles will be flagged for admin reallocation.
                </span>
              </div>
            )}

            <div className="form-actions">
              <button
                type="submit"
                className={previewExcess > 0 ? 'danger-solid-button' : 'primary-button'}
                disabled={updateMutation.isPending}
              >
                <Save size={15} aria-hidden="true" />
                <span>{updateMutation.isPending ? 'Saving...' : 'Save Requirement'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {overAllocated.length > 0 && affected && (
        <section className="card alert-card" role="alert">
          <div className="card-title-row">
            <AlertTriangle size={18} aria-hidden="true" />
            <h3>Over-Allocation Detected</h3>
          </div>
          <p className="muted-text">
            {affected.uncollected.length} uncollected bundle(s) can be split, cancelled, or
            reassigned by an administrator. {affected.collectedOrDelivered.length}{' '}
            collected/delivered bundle(s) remain safely preserved.
          </p>
        </section>
      )}

      <section className="card stack-sm">
        <div className="card-title-row">
          <Truck size={18} aria-hidden="true" />
          <h3>Incoming Allocations &amp; Delivery History</h3>
        </div>
        {shelterQuery.isLoading ? (
          <SkeletonRows rows={3} />
        ) : pickups.length === 0 ? (
          <EmptyState
            icon={<Truck size={26} />}
            title="No incoming pickups yet"
            description="Once an administrator approves a dispatch match, bundles appear here."
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Pickup</th>
                  <th scope="col">Bundle</th>
                  <th scope="col">Status</th>
                  <th scope="col">Volunteer</th>
                  <th scope="col">Updated</th>
                  <th scope="col">Receipt / Proof</th>
                </tr>
              </thead>
              <tbody>
                {pickups.map((p) => (
                  <tr key={p.pickupId}>
                    <td>
                      <code>{p.pickupId.slice(0, 8)}</code>
                    </td>
                    <td className="tabular-nums">
                      <strong>
                        {p.quantity} {p.itemType}
                      </strong>
                    </td>
                    <td>
                      <StatusBadge status={p.status} />
                    </td>
                    <td>
                      {p.volunteerId ? (
                        <span className="actor-chip">
                          <UserAvatar name={p.volunteerId} role="VOLUNTEER" size={22} />
                          <code>{p.volunteerId.slice(0, 10)}…</code>
                        </span>
                      ) : (
                        <span className="muted-text">Unassigned</span>
                      )}
                    </td>
                    <td className="tabular-nums">{new Date(p.updatedAt).toLocaleString()}</td>
                    <td>
                      <div className="inline-controls">
                        {p.evidence && (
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
                            <span>Proof</span>
                          </button>
                        )}
                        {canMutate &&
                        (p.status === 'COLLECTED' || p.status === 'DELIVERED') &&
                        !p.deliveryConfirmedBy ? (
                          <button
                            type="button"
                            className="primary-button"
                            disabled={confirmReceiptMutation.isPending}
                            onClick={() => confirmReceiptMutation.mutate(p.pickupId)}
                          >
                            <CheckCircle2 size={13} aria-hidden="true" />
                            <span>Confirm Receipt</span>
                          </button>
                        ) : p.deliveryConfirmedBy ? (
                          <span className="status-badge badge-green">Receipt Verified</span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ProofLightboxModal proof={proofView} onClose={() => setProofView(null)} />
    </div>
  );
}
