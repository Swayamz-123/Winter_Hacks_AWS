import { useQuery } from '@tanstack/react-query';
import { Building2, Package, Truck } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, SkeletonMetrics, SkeletonRows } from '../../components/FeedbackStates';
import { MetricCard } from '../../components/MetricCard';
import { StatusBadge } from '../../components/StatusBadge';
import { UserAvatar } from '../../components/UserAvatar';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { queryKeys } from '../../utils/queryKeys';
import { useAuth } from '../auth/AuthContext';
import { listCenters } from '../centers/centerService';
import { InventoryPanel } from '../inventory/InventoryPanel';
import { listCenterInventory } from '../inventory/inventoryService';
import { listCenterPickups } from '../pickups/pickupService';

type CenterTab = 'overview' | 'inventory' | 'pickups';
const VALID_TABS = new Set<CenterTab>(['overview', 'inventory', 'pickups']);

export function CenterManagerDashboard() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') as CenterTab | null;
  const activeTab: CenterTab = rawTab && VALID_TABS.has(rawTab) ? rawTab : 'overview';

  const [regionInput, setRegionInput] = useState('default');
  const region = useDebouncedValue(regionInput.trim() || 'default', 300);
  const [selectedCenterId, setSelectedCenterId] = useState('');

  const centersQuery = useQuery({
    queryKey: queryKeys.centers(region),
    queryFn: () => listCenters(region),
  });

  const allCenters = centersQuery.data?.centers ?? [];
  const managedCenters =
    user?.role === 'ADMIN'
      ? allCenters
      : allCenters.filter((c) => user && c.managerIds.includes(user.userId));

  const activeCenterId = managedCenters.some((c) => c.centerId === selectedCenterId)
    ? selectedCenterId
    : (managedCenters[0]?.centerId ?? '');
  const activeCenter = managedCenters.find((c) => c.centerId === activeCenterId);

  const invSummaryQuery = useQuery({
    queryKey: queryKeys.centerInventory(activeCenterId),
    queryFn: () => listCenterInventory(activeCenterId),
    enabled: Boolean(activeCenterId),
  });

  const pickupsQuery = useQuery({
    queryKey: queryKeys.centerPickups(activeCenterId),
    queryFn: () => listCenterPickups(activeCenterId),
    enabled: Boolean(activeCenterId),
    refetchInterval: 15_000,
  });

  const outgoingPickups = pickupsQuery.data?.pickups ?? [];
  const inventoryRows = invSummaryQuery.data?.inventory ?? [];
  const totalAvail = inventoryRows.reduce((s, r) => s + r.availableQty, 0);
  const totalReserved = inventoryRows.reduce((s, r) => s + r.reservedQty, 0);
  const totalTransit = inventoryRows.reduce((s, r) => s + r.inTransitQty, 0);
  const totalDist = inventoryRows.reduce((s, r) => s + r.distributedQty, 0);

  const showMetrics = activeTab === 'overview';
  const showInventory = activeTab === 'overview' || activeTab === 'inventory';
  const showPickups = activeTab === 'overview' || activeTab === 'pickups';

  return (
    <div className="stack-lg">
      <div className="dashboard-toolbar">
        <div>
          <h1 className="page-title">
            {activeTab === 'inventory'
              ? 'Inventory management'
              : activeTab === 'pickups'
                ? 'Outgoing pickups'
                : 'Collection center'}
          </h1>
          <p className="muted-text">
            Log incoming donations, manage safe write-offs, and monitor outgoing volunteer runs.
          </p>
        </div>
        <div className="inline-controls">
          <label className="field compact-field">
            <span>Region</span>
            <input
              value={regionInput}
              placeholder="default"
              onChange={(e) => {
                setRegionInput(e.target.value);
                setSelectedCenterId('');
              }}
            />
          </label>
          {managedCenters.length > 0 && (
            <label className="field compact-field">
              <span>Assigned Center</span>
              <select
                value={activeCenterId}
                onChange={(e) => setSelectedCenterId(e.target.value)}
              >
                {managedCenters.map((c) => (
                  <option key={c.centerId} value={c.centerId}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {centersQuery.isError ? (
        <ErrorState
          title="Unable to load collection centers"
          message={centersQuery.error instanceof Error ? centersQuery.error.message : undefined}
          onRetry={() => void centersQuery.refetch()}
        />
      ) : centersQuery.isLoading ? (
        <SkeletonMetrics count={4} />
      ) : !activeCenter ? (
        <section className="card">
          <EmptyState
            icon={<Building2 size={24} />}
            title="No collection centers assigned"
            description={`Your account is not linked to a center in region "${region}". Ask an administrator to assign you to a hub.`}
          />
        </section>
      ) : (
        <>
          {showMetrics && (
            <div className="metrics-grid tabular-nums">
              <MetricCard
                label="Available Stock"
                value={totalAvail}
                hint="Ready to allocate"
                icon={<Package size={15} aria-hidden="true" />}
              />
              <MetricCard label="Reserved" value={totalReserved} tone="warning" hint="Awaiting pickup" />
              <MetricCard label="In Transit" value={totalTransit} hint="Collected" />
              <MetricCard label="Delivered" value={totalDist} tone="success" />
            </div>
          )}

          {showInventory && (
            <InventoryPanel
              key={activeCenter.centerId}
              centerId={activeCenter.centerId}
              centerName={activeCenter.name}
              canMutate
            />
          )}

          {showPickups && (
            <section className="card stack-md">
              <div className="card-title-row">
                <Truck size={17} aria-hidden="true" />
                <h2>Outgoing pickups — {activeCenter.name}</h2>
              </div>

              {pickupsQuery.isError ? (
                <ErrorState
                  title="Unable to load outgoing pickups"
                  message={pickupsQuery.error instanceof Error ? pickupsQuery.error.message : undefined}
                  onRetry={() => void pickupsQuery.refetch()}
                />
              ) : pickupsQuery.isLoading ? (
                <SkeletonRows rows={3} />
              ) : outgoingPickups.length === 0 ? (
                <EmptyState
                  icon={<Truck size={22} />}
                  title="No outgoing pickups yet"
                  description="Reserved bundles appear here once an administrator confirms a dispatch match."
                />
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Pickup</th>
                        <th scope="col">Bundle</th>
                        <th scope="col">Destination Shelter</th>
                        <th scope="col">Volunteer</th>
                        <th scope="col">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {outgoingPickups.map((p) => (
                        <tr key={p.pickupId}>
                          <td><code>{p.pickupId.slice(0, 8)}</code></td>
                          <td className="tabular-nums">
                            <span className="item-category-chip">
                              <span className={`item-dot item-dot-${p.itemType}`} />
                              <strong>{p.quantity}</strong> {p.itemType}
                            </span>
                          </td>
                          <td>
                            {p.shelter?.name ? (
                              <strong>{p.shelter.name}</strong>
                            ) : (
                              <code>{p.shelterId.slice(0, 8)}</code>
                            )}
                          </td>
                          <td>
                            {p.volunteerId ? (
                              <span className="actor-chip">
                                <UserAvatar name={p.volunteerId} role="VOLUNTEER" size={22} />
                                <code>{p.volunteerId.slice(0, 10)}</code>
                              </span>
                            ) : (
                              <span className="muted-text">Unassigned</span>
                            )}
                          </td>
                          <td><StatusBadge status={p.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
