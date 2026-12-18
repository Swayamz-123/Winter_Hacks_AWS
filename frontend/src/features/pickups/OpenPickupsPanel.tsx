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
        text: `Pickup claimed (${res.pickup.quantity} ${res.pickup.itemType}). Ready for collection.`,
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
        'Browser location unavailable. Click or drag a pin on the map to measure distances.',
      );
      return;
    }

    setLocationNotice('Detecting approximate location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(4));
        setLng(pos.coords.longitude.toFixed(4));
        setSortBy('distance');
        setLocationNotice('Pin placed near your location. Drag it on the map anytime to adjust.');
      },
      () => {
        setLocationNotice(
          'Location permission declined — click anywhere on the map to place your pin manually.',
        );
      },
      { enableHighAccuracy: false, timeout: 7000 },
    );
  }

  function handlePinLocationChange(nextLat: number, nextLng: number) {
    setLat(String(nextLat));
    setLng(String(nextLng));
    setSortBy('distance');
    setLocationNotice(`Showing distances from pin (${nextLat}, ${nextLng}).`);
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
          <h2>Available Pickups Map</h2>
        </div>
        <div className="inline-controls">
          <button
            type="button"
            className="secondary-button"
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
          <span>Category</span>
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
            <option value="distance">Nearest to Pin</option>
            <option value="availability">Bundle Size</option>
          </select>
        </label>
        <label className="field">
          <span>Pin Latitude</span>
          <input
            type="number"
            step="any"
            placeholder="Click map or enter"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Pin Longitude</span>
          <input
            type="number"
            step="any"
            placeholder="Click map or enter"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Max Distance (km)</span>
          <input
            type="number"
            min={1}
            placeholder="Any"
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

      <div className="volunteer-map-layout">
        <PickupMap
          pickups={pickups}
          volunteerCoords={parsedVolunteerCoords}
          selectedPickupId={selectedPickupId}
          onSelectPickup={setSelectedPickupId}
          onVolunteerLocationChange={handlePinLocationChange}
          onClaimPickup={
            canClaim
              ? (pickupId) => {
                  setFeedback(null);
                  claimMutation.mutate(pickupId);
                }
              : undefined
          }
          isClaiming={claimMutation.isPending}
        />

        <div className="stack-sm">
          {openQuery.isLoading ? (
            <p className="status-text">Finding available pickups...</p>
          ) : pickups.length === 0 ? (
            <div className="card">
              <p className="muted-text">No open pickups match your current filters.</p>
            </div>
          ) : (
            <div className="pickup-card-list" role="list" aria-label="Open pickup routes">
              {pickups.map((p) => {
                const isSelected = p.pickupId === (selectedPickupId ?? pickups[0]?.pickupId);
                return (
                  <div
                    key={p.pickupId}
                    role="listitem"
                    className={`pickup-route-card ${isSelected ? 'pickup-route-card-selected' : ''}`}
                    onClick={() => setSelectedPickupId(p.pickupId)}
                  >
                    <div className="pickup-route-card-head">
                      <div>
                        <strong>
                          {p.quantity} {p.itemType}
                        </strong>
                        <div className="muted-text">
                          {p.center?.name ?? 'Hub'} → {p.shelter?.name ?? 'Shelter'}
                        </div>
                      </div>
                      <div className="inline-controls">
                        {p.shelter && (
                          <span
                            className={`status-badge ${p.shelter.priority === 1 ? 'badge-red' : 'badge-amber'}`}
                          >
                            P{p.shelter.priority}
                          </span>
                        )}
                        <StatusBadge status={p.status} />
                      </div>
                    </div>

                    <div className="muted-text">
                      Route: {p.distanceKm} km
                      {p.volunteerDistanceKm !== undefined && (
                        <> · <strong>{p.volunteerDistanceKm} km from you</strong></>
                      )}
                      {p.centerAvailableQty !== undefined && (
                        <> · Hub stock: {p.centerAvailableQty}</>
                      )}
                    </div>

                    {canClaim && (
                      <div className="inline-controls">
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
                          <span>Claim Pickup</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
