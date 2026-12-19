import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Compass, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/FeedbackStates';
import { useToast } from '../../components/ToastContext';
import { ApiError } from '../../services/apiClient';
import { type AllocationSuggestion, ITEM_TYPES, type ItemType } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import { confirmAllocation, fetchAllocationSuggestions } from './allocationService';

export function AllocationSuggestionsPanel({ region = 'default' }: { region?: string }) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [itemFilter, setItemFilter] = useState<ItemType | ''>('');
  const [customQtyMap, setCustomQtyMap] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const suggestionsQuery = useQuery({
    queryKey: queryKeys.allocationSuggestions(region, itemFilter || undefined),
    queryFn: () => fetchAllocationSuggestions(region, itemFilter || undefined),
  });

  const confirmMutation = useMutation({
    mutationFn: ({ s, qty, key }: { s: AllocationSuggestion; qty: number; key: string }) => {
      setBusyKey(key);
      return confirmAllocation({
        centerId: s.centerId,
        shelterId: s.shelterId,
        itemType: s.itemType,
        quantity: qty,
      });
    },
    onSuccess: async (res) => {
      pushToast({
        tone: 'success',
        title: 'Allocation Confirmed',
        message: `Reserved ${res.pickup.quantity} ${res.pickup.itemType} and opened pickup ${res.pickup.pickupId.slice(0, 8)}.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['allocations'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['demands'] }),
        queryClient.invalidateQueries({ queryKey: ['pickups'] }),
        queryClient.invalidateQueries({ queryKey: ['shelters'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
        queryClient.invalidateQueries({ queryKey: queryKeys.audits }),
      ]);
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Allocation failed',
        message: err instanceof ApiError ? err.message : 'Could not reserve inventory.',
      });
    },
    onSettled: () => setBusyKey(null),
  });

  const suggestions = suggestionsQuery.data?.suggestions ?? [];

  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-row">
          <Compass size={19} aria-hidden="true" />
          <h2>Recommended Dispatch Matches</h2>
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
        Haversine-ranked suggestions are read-only and never lock stock until you click Confirm
        &amp; Reserve. Adjust quantity below if you prefer partial dispatch.
      </p>

      {suggestionsQuery.isError ? (
        <ErrorState
          title="Could not load dispatch suggestions"
          message={suggestionsQuery.error instanceof Error ? suggestionsQuery.error.message : undefined}
          onRetry={() => void suggestionsQuery.refetch()}
        />
      ) : suggestionsQuery.isLoading ? (
        <SkeletonRows rows={3} />
      ) : suggestions.length === 0 ? (
        <EmptyState
          icon={<Compass size={26} />}
          title="All matched stock is dispatched"
          description={`No unmet shelter demand paired with available hub stock in region "${region}".`}
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">From → To Shelter</th>
                <th scope="col">Item</th>
                <th scope="col">Qty</th>
                <th scope="col">Distance</th>
                <th scope="col">Why Matched</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {suggestions.map((s) => {
                const key = `${s.centerId}-${s.shelterId}-${s.itemType}`;
                const qtyRaw = customQtyMap[key] ?? String(s.suggestedQty);
                const parsedQty = Math.floor(Number(qtyRaw));
                const validQty =
                  Number.isFinite(parsedQty) && parsedQty >= 1 && parsedQty <= s.suggestedQty;
                const rowBusy = busyKey === key && confirmMutation.isPending;

                return (
                  <tr key={key}>
                    <td>
                      <strong>{s.centerName}</strong> → <strong>{s.shelterName}</strong>{' '}
                      <span
                        className={`status-badge ${s.shelterPriority === 1 ? 'badge-red' : 'badge-amber'}`}
                      >
                        P{s.shelterPriority}
                      </span>
                    </td>
                    <td>{s.itemType}</td>
                    <td>
                      <input
                        type="number"
                        className="qty-inline-input tabular-nums"
                        aria-label={`Quantity to reserve for ${s.shelterName}`}
                        min={1}
                        max={s.suggestedQty}
                        step={1}
                        value={qtyRaw}
                        onChange={(e) =>
                          setCustomQtyMap((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                      />
                    </td>
                    <td className="tabular-nums">{s.distanceKm} km</td>
                    <td className="reason-cell">{s.reason}</td>
                    <td>
                      <button
                        type="button"
                        className="primary-button"
                        disabled={confirmMutation.isPending || !validQty}
                        onClick={() => confirmMutation.mutate({ s, qty: parsedQty, key })}
                      >
                        <Check size={14} aria-hidden="true" />
                        <span>{rowBusy ? 'Reserving...' : 'Confirm & Reserve'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
