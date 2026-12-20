import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Hand, LocateFixed, MapPin, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/FeedbackStates';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/ToastContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { ApiError } from '../../services/apiClient';
import { ITEM_TYPES, type ItemType } from '../../types/domain';
import { queryKeys } from '../../utils/queryKeys';
import { PickupMap } from './PickupMap';
import { claimPickup, listOpenPickups, type PickupSortBy } from './pickupService';

export function OpenPickupsPanel({ canClaim }: { canClaim: boolean }) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [regionInput, setRegionInput] = useState('default');
  const [itemType, setItemType] = useState<ItemType | ''>('');
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [maxDistInput, setMaxDistInput] = useState('');
  const [sortBy, setSortBy] = useState<PickupSortBy>('urgency');
  const [selectedPickupId, setSelectedPickupId] = useState<string | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  const region = useDebouncedValue(regionInput.trim() || 'default', 300);
  const lat = useDebouncedValue(latInput.trim(), 350);
  const lng = useDebouncedValue(lngInput.trim(), 350);
  const maxDistanceKm = useDebouncedValue(maxDistInput.trim(), 350);

  const latNum = Number(lat);
  const lngNum = Number(lng);
  const hasValidCoords =
    Boolean(lat && lng) &&
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    latNum >= -90 &&
    latNum <= 90 &&
    lngNum >= -180 &&
    lngNum <= 180;
  const distNeedsCoords = Boolean(maxDistanceKm && !hasValidCoords);

  const filters = {
    region,
    ...(itemType ? { itemType } : {}),
    ...(hasValidCoords ? { lat, lng } : {}),
    ...(hasValidCoords && maxDistanceKm ? { maxDistanceKm } : {}),
    sortBy,
  };

  const openQuery = useQuery({
    queryKey: queryKeys.openPickups(filters),
    queryFn: () => listOpenPickups(filters),
    refetchInterval: 15_000,
  });

  const claimMutation = useMutation({
    mutationFn: (pickupId: string) => {
      setClaimingId(pickupId);
      return claimPickup(pickupId);
    },
    onSuccess: async (res) => {
      pushToast({
        tone: 'success',
        title: 'Pickup Claimed!',
        message: `Assigned ${res.pickup.quantity} ${res.pickup.itemType} to you. Ready for collection.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pickups'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
      ]);
    },
    onError: async (err) => {
      const isConflict = err instanceof ApiError && err.status === 409;
      pushToast({
        tone: isConflict ? 'warning' : 'error',
        title: isConflict ? 'Pickup already claimed' : 'Claim failed',
        message: isConflict
          ? "This pickup was just claimed by another volunteer. We've refreshed the available pickups so you can choose another one."
          : err instanceof ApiError
            ? err.message
            : 'Unable to claim this pickup right now. Please try again.',
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pickups'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
      ]);
    },
    onSettled: () => setClaimingId(null),
  });

  function requestBrowserLocation() {
    if (!('geolocation' in navigator)) {
      pushToast({
        tone: 'warning',
        message: 'Browser location unavailable. Click anywhere on the map to drop your pin.',
      });
      return;
    }

    pushToast({ tone: 'info', message: 'Detecting your location...' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatInput(pos.coords.latitude.toFixed(4));
        setLngInput(pos.coords.longitude.toFixed(4));
        setSortBy('distance');
        pushToast({ tone: 'success', message: 'Location pin placed. Sorted by nearest route.' });
      },
      () => {
        pushToast({
          tone: 'warning',
          message: 'Location denied — click anywhere on the map to place your pin.',
        });
      },
      { enableHighAccuracy: false, timeout: 7000 },
    );
  }

  function handlePinLocationChange(nextLat: number, nextLng: number) {
    setLatInput(String(nextLat));
    setLngInput(String(nextLng));
    setSortBy('distance');
    pushToast({ tone: 'info', message: `Pin moved (${nextLat}, ${nextLng}).` });
  }

  const pickups = openQuery.data?.pickups ?? [];
  const parsedVolunteerCoords = hasValidCoords ? { lat: latNum, lng: lngNum } : null;

  return (
    <section className="card stack-md">
      <div className="card-header">
        <div className="card-title-row">
          <MapPin size={18} aria-hidden="true" />
          <h2>Available Pickups Map</h2>
        </div>
        <div className="inline-controls">
          <button type="button" className="secondary-button" onClick={requestBrowserLocation}>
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

      <div className="filter-chip-row" role="group" aria-label="Filter pickups by item category">
        <button
          type="button"
          className={`filter-chip ${itemType === '' ? 'filter-chip-active' : ''}`}
          onClick={() => setItemType('')}
        >
          All Items
        </button>
        {ITEM_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            className={`filter-chip ${itemType === t ? 'filter-chip-active' : ''}`}
            onClick={() => setItemType(t)}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="form-grid">
        <label className="field">
          <span>Region</span>
          <input value={regionInput} onChange={(e) => setRegionInput(e.target.value)} />
        </label>
        <label className="field">
          <span>Sort By</span>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as PickupSortBy)}>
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
            min={-90}
            max={90}
            placeholder="Click map"
            value={latInput}
            onChange={(e) => setLatInput(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Pin Longitude</span>
          <input
            type="number"
            step="any"
            min={-180}
            max={180}
            placeholder="Click map"
            value={lngInput}
            onChange={(e) => setLngInput(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Max Distance (km)</span>
          <input
            type="number"
            min={1}
            placeholder="Any"
            value={maxDistInput}
            onChange={(e) => setMaxDistInput(e.target.value)}
          />
        </label>
      </div>

      {distNeedsCoords && (
        <div className="status-banner status-warning" role="alert">
          <span>Click the map or press &quot;Use My Location&quot; to filter by max distance.</span>
        </div>
      )}

      {openQuery.isError ? (
        <ErrorState
          title="Unable to load open pickups"
          message={openQuery.error instanceof Error ? openQuery.error.message : undefined}
          onRetry={() => void openQuery.refetch()}
        />
      ) : (
        <div className="volunteer-map-layout">
          <PickupMap
            pickups={pickups}
            volunteerCoords={parsedVolunteerCoords}
            selectedPickupId={selectedPickupId}
            onSelectPickup={setSelectedPickupId}
            onVolunteerLocationChange={handlePinLocationChange}
            onClaimPickup={canClaim ? (pickupId) => claimMutation.mutate(pickupId) : undefined}
            isClaiming={claimMutation.isPending}
          />

          <div className="stack-sm">
            {openQuery.isLoading ? (
              <SkeletonRows rows={4} />
            ) : pickups.length === 0 ? (
              <EmptyState
                icon={<MapPin size={26} />}
                title="No open pickups found"
                description="Try clearing category/distance filters or check back shortly."
              />
            ) : (
              <div className="pickup-card-list" role="list" aria-label="Open pickup routes">
                {pickups.map((p) => {
                  const isSelected = p.pickupId === (selectedPickupId ?? pickups[0]?.pickupId);
                  const rowBusy = claimingId === p.pickupId && claimMutation.isPending;
                  return (
                    <div
                      key={p.pickupId}
                      role="listitem"
                      tabIndex={0}
                      className={`pickup-route-card ${isSelected ? 'pickup-route-card-selected' : ''}`}
                      onClick={() => setSelectedPickupId(p.pickupId)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedPickupId(p.pickupId);
                        }
                      }}
                    >
                      <div className="pickup-route-card-head">
                        <div>
                          <strong className="tabular-nums">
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

                      <div className="pickup-route-card-foot">
                        <span className="muted-text tabular-nums">
                          {p.distanceKm} km route
                          {p.volunteerDistanceKm !== undefined
                            ? ` · ${p.volunteerDistanceKm} km away`
                            : ''}
                        </span>
                        {canClaim && (
                          <button
                            type="button"
                            className="primary-button"
                            disabled={claimMutation.isPending}
                            onClick={(e) => {
                              e.stopPropagation();
                              claimMutation.mutate(p.pickupId);
                            }}
                          >
                            <Hand size={13} aria-hidden="true" />
                            <span>{rowBusy ? 'Claiming...' : 'Claim'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
