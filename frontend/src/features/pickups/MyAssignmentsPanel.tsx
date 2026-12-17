import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PackageCheck, Truck } from 'lucide-react';
import { useState } from 'react';
import { StatusBadge } from '../../components/StatusBadge';
import { ApiError } from '../../services/apiClient';
import { queryKeys } from '../../utils/queryKeys';
import {
  collectPickup,
  deliverPickup,
  listMyAssignments,
} from './pickupService';

export function MyAssignmentsPanel() {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);

  const assignmentsQuery = useQuery({
    queryKey: queryKeys.myAssignments,
    queryFn: listMyAssignments,
  });

  const collectMutation = useMutation({
    mutationFn: (pickupId: string) => collectPickup(pickupId),
    onSuccess: async (res) => {
      setFeedback(`Collected pickup ${res.pickup.pickupId.slice(0, 8)} (now in transit).`);
      await queryClient.invalidateQueries({ queryKey: ['pickups'] });
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => {
      setFeedback(err instanceof ApiError ? err.message : 'Collection confirmation failed');
    },
  });

  const deliverMutation = useMutation({
    mutationFn: (pickupId: string) => deliverPickup(pickupId),
    onSuccess: async (res) => {
      setFeedback(`Delivered pickup ${res.pickup.pickupId.slice(0, 8)}.`);
      await queryClient.invalidateQueries({ queryKey: ['pickups'] });
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      await queryClient.invalidateQueries({ queryKey: ['demands'] });
    },
    onError: (err) => {
      setFeedback(err instanceof ApiError ? err.message : 'Delivery confirmation failed');
    },
  });

  const assignments = assignmentsQuery.data?.pickups ?? [];

  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-row">
          <Truck size={18} aria-hidden="true" />
          <h2>My Assigned Pickups</h2>
        </div>
      </div>

      {feedback && <p className="feedback-banner">{feedback}</p>}

      {assignmentsQuery.isLoading ? (
        <p className="status-text">Loading assignments...</p>
      ) : assignments.length === 0 ? (
        <p className="muted-text">You have not claimed any pickups yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Pickup ID</th>
                <th>Item &amp; Qty</th>
                <th>Distance</th>
                <th>Status</th>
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
                    <strong>
                      {p.quantity} {p.itemType}
                    </strong>
                  </td>
                  <td>{p.distanceKm} km</td>
                  <td>
                    <StatusBadge status={p.status} />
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
                    {(p.status === 'DELIVERED' || p.status === 'CANCELLED') && (
                      <span className="muted-text">Completed</span>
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
