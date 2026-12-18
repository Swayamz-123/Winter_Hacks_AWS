import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, RefreshCw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { StatusBadge } from '../../components/StatusBadge';
import { ApiError } from '../../services/apiClient';
import { ITEM_TYPES, type ItemType, type ReallocationRecommendation } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import {
  approveReallocation,
  fetchReallocationRecommendations,
} from './allocationService';

export function ReallocationRecommendationsPanel({ region = 'default' }: { region?: string }) {
  const queryClient = useQueryClient();
  const [itemFilter, setItemFilter] = useState<ItemType | ''>('');
  const [pendingConfirm, setPendingConfirm] = useState<ReallocationRecommendation | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const recsQuery = useQuery({
    queryKey: queryKeys.reallocationRecommendations(region, itemFilter || undefined),
    queryFn: () => fetchReallocationRecommendations(region, itemFilter || undefined),
  });

  const approveMutation = useMutation({
    mutationFn: (rec: ReallocationRecommendation) =>
      approveReallocation({
        pickupId: rec.pickupId,
        targetShelterId: rec.targetShelterId,
        quantity: rec.suggestedQty,
      }),
    onSuccess: async (res, rec) => {
      setPendingConfirm(null);
      setFeedback({
        type: 'ok',
        text: `Approved ${res.mode === 'SPLIT_OPEN_PICKUP' ? 'partial split' : 'full'} reallocation of ${res.reallocatedQty} ${rec.itemType} from ${rec.sourceShelterName} to ${rec.targetShelterName}.`,
      });
      await queryClient.invalidateQueries({ queryKey: ['allocations'] });
      await queryClient.invalidateQueries({ queryKey: ['over-allocations'] });
      await queryClient.invalidateQueries({ queryKey: ['shelters'] });
      await queryClient.invalidateQueries({ queryKey: ['pickups'] });
      await queryClient.invalidateQueries({ queryKey: queryKeys.audits });
    },
    onError: (err) => {
      setPendingConfirm(null);
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Reallocation approval failed',
      });
    },
  });

  const recommendations = recsQuery.data?.recommendations ?? [];

  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-row">
          <Sparkles size={19} aria-hidden="true" />
          <h2>Intelligent Reallocation Recommendations</h2>
        </div>

        <div className="inline-controls">
          <select
            aria-label="Filter reallocation recommendations by item type"
            value={itemFilter}
            onChange={(e) => setItemFilter(e.target.value as ItemType | '')}
          >
            <option value="">All Items</option>
            {ITEM_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="refresh-button"
            onClick={() => void recsQuery.refetch()}
            disabled={recsQuery.isFetching}
          >
            <RefreshCw
              size={14}
              className={recsQuery.isFetching ? 'spin' : undefined}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <p className="muted-text">
        Identifies excess uncollected allocations (OPEN or CLAIMED only) and ranks safe
        redistributions to shelters with unmet demand. Collected/delivered stock is never touched.
      </p>

      {feedback && (
        <div
          className={`status-banner ${feedback.type === 'ok' ? 'status-ok' : 'status-error'}`}
          role="status"
        >
          <span>{feedback.text}</span>
        </div>
      )}

      {pendingConfirm && (
        <div className="card alert-card" role="dialog" aria-label="Confirm Reallocation">
          <p>
            <strong>Confirm Admin Reallocation:</strong> Move{' '}
            <strong>
              {pendingConfirm.suggestedQty} {pendingConfirm.itemType}
            </strong>{' '}
            from <strong>{pendingConfirm.sourceShelterName}</strong> to{' '}
            <strong>{pendingConfirm.targetShelterName}</strong> (
            {pendingConfirm.mode === 'SPLIT_OPEN_PICKUP'
              ? 'splits OPEN bundle atomically'
              : 'full pickup reassignment'}
            )?
          </p>
          <div className="inline-controls">
            <button
              type="button"
              className="primary-button"
              disabled={approveMutation.isPending}
              onClick={() => approveMutation.mutate(pendingConfirm)}
            >
              {approveMutation.isPending ? 'Executing...' : 'Confirm & Execute'}
            </button>
            <button
              type="button"
              className="refresh-button"
              disabled={approveMutation.isPending}
              onClick={() => setPendingConfirm(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {recsQuery.isLoading ? (
        <p className="status-text">Analyzing excess allocations...</p>
      ) : recommendations.length === 0 ? (
        <p className="muted-text">
          No eligible excess allocations require redistribution in region {region}.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>From → To Shelter</th>
                <th>Item &amp; Qty</th>
                <th>Pickup State</th>
                <th>Impact / Feasibility</th>
                <th>Explanation</th>
                <th>Admin Approval</th>
              </tr>
            </thead>
            <tbody>
              {recommendations.map((rec) => (
                <tr key={rec.recommendationKey}>
                  <td>
                    <div>
                      <strong>{rec.sourceShelterName}</strong> →{' '}
                      <strong>{rec.targetShelterName}</strong> (P{rec.targetShelterPriority})
                    </div>
                    <div className="muted-text">
                      From {rec.centerName} ({rec.distanceKm} km)
                    </div>
                  </td>
                  <td>
                    <strong>
                      {rec.suggestedQty} {rec.itemType}
                    </strong>
                    <div className="muted-text">
                      {rec.mode === 'SPLIT_OPEN_PICKUP' ? 'Atomic split' : 'Full bundle'}
                    </div>
                  </td>
                  <td>
                    <StatusBadge status={rec.pickupStatus} />
                  </td>
                  <td>
                    <strong>{rec.impactScore}</strong>/100
                    <div>
                      <span
                        className={`status-badge ${rec.feasibility === 'HIGH' ? 'badge-green' : 'badge-amber'}`}
                      >
                        {rec.feasibility}
                      </span>
                    </div>
                  </td>
                  <td className="reason-cell">{rec.reason}</td>
                  <td>
                    <button
                      type="button"
                      className="primary-button"
                      disabled={approveMutation.isPending}
                      onClick={() => {
                        setFeedback(null);
                        setPendingConfirm(rec);
                      }}
                    >
                      <ArrowRightLeft size={14} aria-hidden="true" />
                      <span>Approve &amp; Reallocate</span>
                    </button>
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
