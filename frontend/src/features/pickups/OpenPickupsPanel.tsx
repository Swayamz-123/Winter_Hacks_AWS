import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Hand, LocateFixed, MapPin, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { StatusBadge } from '../../components/StatusBadge';
import { ApiError } from '../../services/apiClient';
import { ITEM_TYPES, type ItemType } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import { PickupMap } from './PickupMap';
import { claimPickup, listOpenPickups, type PickupSortBy } from './pickupService';

export function OpenPickupsPanel({ canClaim }: { canClaim: boolean }) {
  const queryClient = useQueryClient();
  const [region, setRegion] = useState('default');
  const [itemType, setItemType] = useState<ItemType | ''>('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [maxDistanceKm, setMaxDistanceKm] = useState('');
  const [sortBy, setSortBy] = useState<PickupSortBy>('urgency');
  const [selectedPickupId, setSelectedPickupId] = useState<string | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  const hasCoords = Boolean(lat.trim() && lng.trim());
  const filters = {
    region: region.trim() || 'default',
    ...(itemType ? { itemType } : {}),
    ...(hasCoords ? { lat: lat.trim(), lng: lng.trim() } : {}),
    ...(maxDistanceKm.trim() ? { maxDistanceKm: maxDistanceKm.trim() } : {}),
    sortBy,
  };

  const openQuery = useQuery({
    queryKey: queryKeys.openPickups(filters),
    queryFn: () => listOpenPickups(filters),
    refetchInterval: 12_000,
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

  function requestBrowserLocation() {
    if (!('geolocation' in navigator)) {
      setLocationNotice(
        'Browser geolocation is unavailable. Showing all region pickups; you may enter approximate coordinates manually.',
      );
      return;
    }

    setLocationNotice('Requesting approximate location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // Round to ~10m-100m precision to avoid storing/sending unnecessarily exact coordinates
        setLat(pos.coords.latitude.toFixed(4));
        setLng(pos.coords.longitude.toFixed(4));
        setSortBy('distance');
        setLocationNotice('Using your approximate browser location to compute distances.');
      },
      () => {
        setLocationNotice(
          'Location permission denied — showing all pickups in region. You can still sort by urgency or enter coordinates manually.',
        );
      },
      { enableHighAccuracy: false, timeout: 7000 },
    );
  }

  const pickups = openQuery.data?.pickups ?? [];
  const parsedVolunteerCoords =
    hasCoords && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
      ? { lat: Number(lat), lng: Number(lng) }
      : null;

  return (
    <section className="card stack-md">
      <div className="card-header">
        <div className="card-title-row">
          <MapPin size={18} aria-hidden="true" />
          <h2>Available OPEN Pickups</h2>
        </div>
        <div className="inline-controls">
          <button
            type="button"
            className="refresh-button"
            onClick={requestBrowserLocation}
          >
            <LocateFixed size={14} aria-hidden="true" />
            <span>Use My Location</span>
          </button>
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
      </div>

      {locationNotice && (
        <div className="status-banner status-ok" role="status">
          <span>{locationNotice}</span>
        </div>
      )}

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
          <span>Sort By</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as PickupSortBy)}
          >
            <option value="urgency">Shelter Urgency</option>
            <option value="distance">Distance (Nearest)</option>
            <option value="availability">Bundle Qty / Availability</option>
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

      {pickups.length > 0 && (
        <PickupMap
          pickups={pickups}
          volunteerCoords={parsedVolunteerCoords}
          selectedPickupId={selectedPickupId}
          onSelectPickup={setSelectedPickupId}
        />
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
                <th>To Shelter (Urgency)</th>
                <th>Item &amp; Qty</th>
                <th>Distance</th>
                <th>Status</th>
                {canClaim && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {pickups.map((p) => {
                const isSelected = p.pickupId === selectedPickupId;
                return (
                  <tr
                    key={p.pickupId}
                    className={isSelected ? 'selected-row' : undefined}
                    onClick={() => setSelectedPickupId(p.pickupId)}
                  >
                    <td>
                      <code>{p.pickupId.slice(0, 8)}</code>
                    </td>
                    <td>
                      <strong>{p.center?.name ?? p.centerId.slice(0, 8)}</strong>
                      {p.center?.address && (
                        <div className="muted-text">{p.center.address}</div>
                      )}
                    </td>
                    <td>
                      <strong>{p.shelter?.name ?? p.shelterId.slice(0, 8)}</strong>{' '}
                      {p.shelter && (
                        <span
                          className={`status-badge ${p.shelter.priority === 1 ? 'badge-red' : 'badge-amber'}`}
                        >
                          P{p.shelter.priority}
                        </span>
                      )}
                      {p.shelter?.address && (
                        <div className="muted-text">{p.shelter.address}</div>
                      )}
                    </td>
                    <td>
                      <strong>
                        {p.quantity} {p.itemType}
                      </strong>
                      {p.centerAvailableQty !== undefined && (
                        <div className="muted-text">
                          Center stock avail: {p.centerAvailableQty}
                        </div>
                      )}
                    </td>
                    <td>
                      <div>Route: {p.distanceKm} km</div>
                      {p.volunteerDistanceKm !== undefined && (
                        <div className="muted-text">
                          <strong>{p.volunteerDistanceKm} km</strong> from you
                        </div>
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
                          onClick={(e) => {
                            e.stopPropagation();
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
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
