import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Hand, MapPin, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { StatusBadge } from '../../components/StatusBadge';
import { ApiError } from '../../services/apiClient';
import { ITEM_TYPES, type ItemType } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import { claimPickup, listOpenPickups } from './pickupService';

export function OpenPickupsPanel({ canClaim }: { canClaim: boolean }) {
  const queryClient = useQueryClient();
  const [region, setRegion] = useState('default');
  const [itemType, setItemType] = useState<ItemType | ''>('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [maxDistanceKm, setMaxDistanceKm] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  const filters = {
    region: region.trim() || 'default',
    ...(itemType ? { itemType } : {}),
    ...(lat.trim() && lng.trim() ? { lat: lat.trim(), lng: lng.trim() } : {}),
    ...(maxDistanceKm.trim() ? { maxDistanceKm: maxDistanceKm.trim() } : {}),
  };

  const openQuery = useQuery({
    queryKey: queryKeys.openPickups(filters),
    queryFn: () => listOpenPickups(filters),
  });

  const claimMutation = useMutation({
    mutationFn: (pickupId: string) => claimPickup(pickupId),
    onSuccess: async (res) => {
      setFeedback({
        type: 'ok',
        text: `Claimed pickup ${res.pickup.pickupId.slice(0, 8)} (${res.pickup.quantity} ${res.pickup.itemType}).`,
      });
      await queryClient.invalidateQueries({ queryKey: ['pickups'] });
    },
    onError: async (err) => {
      setFeedback({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.message
            : 'Unable to claim pickup; another volunteer may have claimed it.',
      });
      await queryClient.invalidateQueries({ queryKey: ['pickups'] });
    },
  });

  const pickups = openQuery.data?.pickups ?? [];

  return (
    <section className="card">
      <div className="card-header">
        <div className="card-title-row">
          <MapPin size={18} aria-hidden="true" />
          <h2>Available OPEN Pickups</h2>
        </div>
        <button
          type="button"
          className="refresh-button"
          onClick={() => void openQuery.refetch()}
          disabled={openQuery.isFetching}
        >
          <RefreshCw
            size={14}
            className={openQuery.isFetching ? 'spin' : undefined}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </div>

      <div className="form-grid">
        <label className="field">
          <span>Region</span>
          <input value={region} onChange={(e) => setRegion(e.target.value)} />
        </label>
        <label className="field">
          <span>Item Type</span>
          <select
            value={itemType}
            onChange={(e) => setItemType(e.target.value as ItemType | '')}
          >
            <option value="">All Items</option>
            {ITEM_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Your Lat (optional)</span>
          <input
            type="number"
            step="any"
            placeholder="28.6139"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Your Lng (optional)</span>
          <input
            type="number"
            step="any"
            placeholder="77.2090"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Max Km</span>
          <input
            type="number"
            min={1}
            placeholder="25"
            value={maxDistanceKm}
            onChange={(e) => setMaxDistanceKm(e.target.value)}
          />
        </label>
      </div>

      {feedback && (
        <div
          className={`status-banner ${feedback.type === 'ok' ? 'status-ok' : 'status-error'}`}
          role="status"
        >
          <span>{feedback.text}</span>
        </div>
      )}

      {openQuery.isLoading ? (
        <p className="status-text">Loading OPEN pickups...</p>
      ) : pickups.length === 0 ? (
        <p className="muted-text">No OPEN pickups match the current filters.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Pickup</th>
                <th>From Center</th>
                <th>To Shelter</th>
                <th>Item &amp; Qty</th>
                <th>Route Distance</th>
                <th>Status</th>
                {canClaim && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {pickups.map((p) => (
                <tr key={p.pickupId}>
                  <td>
                    <code>{p.pickupId.slice(0, 8)}</code>
                  </td>
                  <td>{p.center?.name ?? p.centerId.slice(0, 8)}</td>
                  <td>{p.shelter?.name ?? p.shelterId.slice(0, 8)}</td>
                  <td>
                    <strong>
                      {p.quantity} {p.itemType}
                    </strong>
                  </td>
                  <td>
                    {p.distanceKm} km
                    {p.volunteerDistanceKm !== undefined && (
                      <div className="muted-text">{p.volunteerDistanceKm} km from you</div>
                    )}
                  </td>
                  <td>
                    <StatusBadge status={p.status} />
                  </td>
                  {canClaim && (
                    <td>
                      <button
                        type="button"
                        className="primary-button"
                        disabled={claimMutation.isPending}
                        onClick={() => {
                          setFeedback(null);
                          claimMutation.mutate(p.pickupId);
                        }}
                      >
                        <Hand size={14} aria-hidden="true" />
                        <span>Claim</span>
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
