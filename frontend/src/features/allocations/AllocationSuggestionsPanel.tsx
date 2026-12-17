import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Compass, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { ApiError } from '../../services/apiClient';
import { type AllocationSuggestion, ITEM_TYPES, type ItemType } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import {
  confirmAllocation,
  fetchAllocationSuggestions,
} from './allocationService';

export function AllocationSuggestionsPanel({ region = 'default' }: { region?: string }) {
  const queryClient = useQueryClient();
  const [itemFilter, setItemFilter] = useState<ItemType | ''>('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const suggestionsQuery = useQuery({
    queryKey: queryKeys.allocationSuggestions(region, itemFilter || undefined),
    queryFn: () => fetchAllocationSuggestions(region, itemFilter || undefined),
  });

  const confirmMutation = useMutation({
    mutationFn: (s: AllocationSuggestion) =>
      confirmAllocation({
        centerId: s.centerId,
        shelterId: s.shelterId,
        itemType: s.itemType,
        quantity: s.suggestedQty,
      }),
    onSuccess: async (res) => {
      setFeedback(
        `Confirmed allocation and created OPEN pickup ${res.pickup.pickupId.slice(0, 8)} (${res.pickup.quantity} ${res.pickup.itemType}).`,
      );
      await queryClient.invalidateQueries({ queryKey: ['allocations'] });
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
      await queryClient.invalidateQueries({ queryKey: ['demands'] });
      await queryClient.invalidateQueries({ queryKey: ['pickups'] });
      await queryClient.invalidateQueries({ queryKey: queryKeys.audits });
    },
    onError: (err) => {
      setFeedback(err instanceof ApiError ? err.message : 'Allocation confirmation failed');
    },
  });

  const suggestions = suggestionsQuery.data?.suggestions ?? [];

  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-row">
          <Compass size={19} aria-hidden="true" />
          <h2>Haversine Allocation Suggestions</h2>
        </div>

        <div className="inline-controls">
          <select
            aria-label="Filter suggestions by item type"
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
            onClick={() => void suggestionsQuery.refetch()}
            disabled={suggestionsQuery.isFetching}
          >
            <RefreshCw
              size={14}
              className={suggestionsQuery.isFetching ? 'spin' : undefined}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <p className="muted-text">
        Suggestions are read-only and never lock inventory until you click Confirm &amp; Reserve.
      </p>

      {feedback && <p className="feedback-banner">{feedback}</p>}

      {suggestionsQuery.isLoading ? (
        <p className="status-text">Calculating matches...</p>
      ) : suggestions.length === 0 ? (
        <p className="muted-text">No unmet demand + available stock matches in region {region}.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>From Center</th>
                <th>To Shelter (Priority)</th>
                <th>Item</th>
                <th>Qty</th>
                <th>Distance</th>
                <th>Explanation</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {suggestions.map((s) => (
                <tr key={`${s.centerId}-${s.shelterId}-${s.itemType}`}>
                  <td>{s.centerName}</td>
                  <td>
                    {s.shelterName} (P{s.shelterPriority})
                  </td>
                  <td>{s.itemType}</td>
                  <td>
                    <strong>{s.suggestedQty}</strong>
                  </td>
                  <td>{s.distanceKm} km</td>
                  <td className="reason-cell">{s.reason}</td>
                  <td>
                    <button
                      type="button"
                      className="primary-button"
                      disabled={confirmMutation.isPending}
                      onClick={() => {
                        setFeedback(null);
                        confirmMutation.mutate(s);
                      }}
                    >
                      <Check size={14} aria-hidden="true" />
                      <span>Confirm &amp; Reserve</span>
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
