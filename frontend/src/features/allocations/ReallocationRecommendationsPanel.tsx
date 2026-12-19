import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, RefreshCw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { ConfirmModal } from '../../components/ConfirmModal';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/FeedbackStates';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/ToastContext';
import { ApiError } from '../../services/apiClient';
import { ITEM_TYPES, type ItemType, type ReallocationRecommendation } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import { approveReallocation, fetchReallocationRecommendations } from './allocationService';

export function ReallocationRecommendationsPanel({ region = 'default' }: { region?: string }) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [itemFilter, setItemFilter] = useState<ItemType | ''>('');
  const [pendingConfirm, setPendingConfirm] = useState<ReallocationRecommendation | null>(null);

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
      pushToast({
        tone: 'success',
        title: 'Reallocation Executed',
        message: `${res.mode === 'SPLIT_OPEN_PICKUP' ? 'Split' : 'Moved'} ${res.reallocatedQty} ${rec.itemType} from ${rec.sourceShelterName} to ${rec.targetShelterName}.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['allocations'] }),
        queryClient.invalidateQueries({ queryKey: ['over-allocations'] }),
        queryClient.invalidateQueries({ queryKey: ['shelters'] }),
        queryClient.invalidateQueries({ queryKey: ['pickups'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
        queryClient.invalidateQueries({ queryKey: queryKeys.audits }),
      ]);
    },
    onError: (err) => {
      setPendingConfirm(null);
      pushToast({
        tone: 'error',
        title: 'Reallocation failed',
        message: err instanceof ApiError ? err.message : 'Unable to execute reallocation.',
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
        Flags excess uncollected bundles (OPEN or CLAIMED only) and ranks safe atomic
        redistributions to shelters with unmet demand. Collected/delivered stock is never touched.
      </p>

      {recsQuery.isError ? (
        <ErrorState
          title="Unable to load reallocation recommendations"
          message={recsQuery.error instanceof Error ? recsQuery.error.message : undefined}
          onRetry={() => void recsQuery.refetch()}
        />
      ) : recsQuery.isLoading ? (
        <SkeletonRows rows={2} />
      ) : recommendations.length === 0 ? (
        <EmptyState
          icon={<Sparkles size={26} />}
          title="No excess allocations detected"
          description={`All shelters in region "${region}" are balanced—no uncollected bundles need redistribution.`}
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">From → To Shelter</th>
                <th scope="col">Bundle</th>
                <th scope="col">State</th>
                <th scope="col">Impact Score</th>
                <th scope="col">Explanation</th>
                <th scope="col">Approval</th>
              </tr>
            </thead>
            <tbody>
              {recommendations.map((rec) => (
                <tr key={rec.recommendationKey}>
                  <td>
                    <div>
                      <strong>{rec.sourceShelterName}</strong> →{' '}
                      <strong>{rec.targetShelterName}</strong>{' '}
                      <span className="muted-text">(P{rec.targetShelterPriority})</span>
                    </div>
                    <div className="muted-text">
                      Hub: {rec.centerName} · {rec.distanceKm} km
                    </div>
                  </td>
                  <td>
                    <strong className="tabular-nums">
                      {rec.suggestedQty} {rec.itemType}
                    </strong>
                    <div className="muted-text">
                      {rec.mode === 'SPLIT_OPEN_PICKUP' ? 'Atomic split' : 'Full reassignment'}
                    </div>
                  </td>
                  <td>
                    <StatusBadge status={rec.pickupStatus} />
                  </td>
                  <td>
                    <div className="score-stack">
                      <div className="bar-label-row tabular-nums">
                        <strong>{rec.impactScore}/100</strong>
                        <span
                          className={`status-badge ${rec.feasibility === 'HIGH' ? 'badge-green' : 'badge-amber'}`}
                        >
                          {rec.feasibility}
                        </span>
                      </div>
                      <div className="bar-track">
                        <div
                          className={`bar-fill ${rec.feasibility === 'HIGH' ? 'bar-green' : 'bar-amber'}`}
                          style={{ width: `${Math.min(100, rec.impactScore)}%` }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="reason-cell">{rec.reason}</td>
                  <td>
                    <button
                      type="button"
                      className="primary-button"
                      disabled={approveMutation.isPending}
                      onClick={() => setPendingConfirm(rec)}
                    >
                      <ArrowRightLeft size={14} aria-hidden="true" />
                      <span>Review &amp; Execute</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingConfirm)}
        title="Approve Atomic Reallocation"
        confirmLabel="Confirm & Execute"
        isPending={approveMutation.isPending}
        description={
          pendingConfirm ? (
            <>
              Move{' '}
              <strong>
                {pendingConfirm.suggestedQty} {pendingConfirm.itemType}
              </strong>{' '}
              from <strong>{pendingConfirm.sourceShelterName}</strong> to{' '}
              <strong>{pendingConfirm.targetShelterName}</strong> (
              {pendingConfirm.mode === 'SPLIT_OPEN_PICKUP'
                ? 'atomically splits the OPEN pickup bundle'
                : 'atomically reassigns the full pickup'}
              ). Audit history and DynamoDB Stream notifications will update immediately.
            </>
          ) : null
        }
        onConfirm={() => {
          if (pendingConfirm) approveMutation.mutate(pendingConfirm);
        }}
        onClose={() => setPendingConfirm(null)}
      />
    </section>
  );
}
