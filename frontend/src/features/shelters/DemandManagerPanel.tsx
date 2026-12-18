import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Eye, Save } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { StatusBadge } from '../../components/StatusBadge';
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
  const [itemType, setItemType] = useState<ItemType>('BLANKETS');
  const [requestedQty, setRequestedQty] = useState('40');
  const [feedback, setFeedback] = useState<string | null>(null);

  const shelterQuery = useQuery({
    queryKey: queryKeys.shelterDetail(shelterId),
    queryFn: () => getShelterDetails(shelterId),
    enabled: Boolean(shelterId),
    refetchInterval: 12_000,
  });

  const overAllocQuery = useQuery({
    queryKey: queryKeys.shelterOverAllocations(shelterId),
    queryFn: () => getShelterOverAllocations(shelterId),
    enabled: Boolean(shelterId) && canMutate,
  });

  const updateMutation = useMutation({
    mutationFn: () => upsertShelterDemand(shelterId, itemType, Number(requestedQty)),
    onSuccess: async (res) => {
      setFeedback(
        `Updated ${res.demand.itemType} requirement to ${res.demand.requestedQty} (status: ${res.demand.status}).`,
      );
      await queryClient.invalidateQueries({ queryKey: queryKeys.shelterDetail(shelterId) });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.shelterOverAllocations(shelterId),
      });
      await queryClient.invalidateQueries({ queryKey: ['over-allocations', 'all'] });
      await queryClient.invalidateQueries({ queryKey: ['allocations'] });
    },
    onError: (err) => {
      setFeedback(err instanceof ApiError ? err.message : 'Failed to update demand');
    },
  });

  const confirmReceiptMutation = useMutation({
    mutationFn: (pickupId: string) =>
      confirmDeliveryReceipt(pickupId, 'Confirmed by shelter coordinator'),
    onSuccess: async (res) => {
      setFeedback(`Confirmed delivery receipt for pickup ${res.pickup.pickupId.slice(0, 8)}.`);
      await queryClient.invalidateQueries({ queryKey: queryKeys.shelterDetail(shelterId) });
      await queryClient.invalidateQueries({ queryKey: ['pickups'] });
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => {
      setFeedback(err instanceof ApiError ? err.message : 'Receipt confirmation failed');
    },
  });

  async function handleViewProof(pickupId: string) {
    try {
      const res = await getEvidenceViewUrl(pickupId);
      window.open(res.viewUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Unable to open proof');
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    updateMutation.mutate();
  }

  const demands = shelterQuery.data?.demands ?? [];
  const pickups = shelterQuery.data?.pickups ?? [];
  const overAllocated = overAllocQuery.data?.overAllocatedDemands ?? [];
  const affected = overAllocQuery.data?.affectedPickups;

  return (
    <div className="stack-md">
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Shelter Requirements — {shelterName}</h2>
            <p className="muted-text">
              Lowering requested quantities below committed stock triggers over-allocation alerts
              without silently releasing collected items.
            </p>
          </div>
        </div>

        {demands.length === 0 ? (
          <p className="muted-text">No requirements registered yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Requested</th>
                  <th>Allocated</th>
                  <th>Fulfilled</th>
                  <th>Remaining</th>
                  <th>Over-Allocated</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {demands.map((d) => (
                  <tr key={d.itemType}>
                    <td>
                      <strong>{d.itemType}</strong>
                    </td>
                    <td>{d.requestedQty}</td>
                    <td>{d.allocatedQty}</td>
                    <td>{d.fulfilledQty}</td>
                    <td>{d.remainingDemand}</td>
                    <td>{d.overAllocatedQty}</td>
                    <td>
                      <StatusBadge status={d.status} />
                    </td>
                  </tr>
                ))}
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
                  required
                  value={requestedQty}
                  onChange={(e) => setRequestedQty(e.target.value)}
                />
              </label>
            </div>

            <div className="form-actions">
              <button
                type="submit"
                className="primary-button"
                disabled={updateMutation.isPending}
              >
                <Save size={15} aria-hidden="true" />
                <span>{updateMutation.isPending ? 'Saving...' : 'Save Requirement'}</span>
              </button>
              {feedback && <span className="feedback-text">{feedback}</span>}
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
            {affected.uncollected.length} uncollected bundle(s) can be cancelled or reassigned by an
            administrator. {affected.collectedOrDelivered.length} collected/delivered bundle(s) are
            preserved.
          </p>
        </section>
      )}

      <section className="card">
        <h3>Incoming Allocations & Delivery History</h3>
        {pickups.length === 0 ? (
          <p className="muted-text">No pickups assigned to this shelter yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Pickup ID</th>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Status</th>
                  <th>Volunteer</th>
                  <th>Updated</th>
                  <th>Receipt / Proof</th>
                </tr>
              </thead>
              <tbody>
                {pickups.map((p) => (
                  <tr key={p.pickupId}>
                    <td>
                      <code>{p.pickupId.slice(0, 8)}</code>
                    </td>
                    <td>{p.itemType}</td>
                    <td>{p.quantity}</td>
                    <td>
                      <StatusBadge status={p.status} />
                    </td>
                    <td>{p.volunteerId ?? 'Unassigned'}</td>
                    <td>{new Date(p.updatedAt).toLocaleString()}</td>
                    <td>
                      <div className="inline-controls">
                        {p.evidence && (
                          <button
                            type="button"
                            className="refresh-button"
                            onClick={() => void handleViewProof(p.pickupId)}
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
    </div>
  );
}
