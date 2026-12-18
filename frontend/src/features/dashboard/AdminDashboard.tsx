import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  ClipboardList,
  Home,
  Package,
  RefreshCw,
  Shuffle,
  XCircle,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { LocationPickerMap } from '../../components/LocationPickerMap';
import { MetricCard } from '../../components/MetricCard';
import { StatusBadge } from '../../components/StatusBadge';
import { ApiError } from '../../services/apiClient';
import { queryKeys } from '../../utils/queryKeys';
import { AllocationSuggestionsPanel } from '../allocations/AllocationSuggestionsPanel';
import { ReallocationRecommendationsPanel } from '../allocations/ReallocationRecommendationsPanel';
import { AnalyticsPanel } from '../analytics/AnalyticsPanel';
import { AUTH_MODE, listCognitoUsers } from '../auth/authService';
import { UserManagementPanel } from '../auth/UserManagementPanel';
import { createCenter, listCenters } from '../centers/centerService';
import { InventoryPanel } from '../inventory/InventoryPanel';
import { listCenterInventory } from '../inventory/inventoryService';
import {
  cancelPickup,
  getEvidenceViewUrl,
  listRecentAudits,
  reassignPickup,
} from '../pickups/pickupService';
import {
  createShelter,
  getShelterDetails,
  listAllOverAllocations,
  listShelters,
} from '../shelters/shelterService';

export function AdminDashboard() {
  const queryClient = useQueryClient();
  const [region, setRegion] = useState('default');
  const [selectedCenterId, setSelectedCenterId] = useState('');
  const [selectedShelterId, setSelectedShelterId] = useState('');
  const [reassignTargetByPickup, setReassignTargetByPickup] = useState<
    Record<string, string>
  >({});
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Register Center form state
  const [centerName, setCenterName] = useState('');
  const [centerAddress, setCenterAddress] = useState('');
  const [centerLat, setCenterLat] = useState('28.6139');
  const [centerLng, setCenterLng] = useState('77.2090');
  const [centerManagers, setCenterManagers] = useState(
    AUTH_MODE === 'cognito' ? '' : 'mgr-1',
  );

  // Register Shelter form state
  const [shelterName, setShelterName] = useState('');
  const [shelterAddress, setShelterAddress] = useState('');
  const [shelterLat, setShelterLat] = useState('28.6350');
  const [shelterLng, setShelterLng] = useState('77.2250');
  const [shelterPriority, setShelterPriority] = useState('1');
  const [shelterCoordinators, setShelterCoordinators] = useState(
    AUTH_MODE === 'cognito' ? '' : 'coord-1',
  );

  const centersQuery = useQuery({
    queryKey: queryKeys.centers(region),
    queryFn: () => listCenters(region),
  });

  const sheltersQuery = useQuery({
    queryKey: queryKeys.shelters(region),
    queryFn: () => listShelters(region),
  });

  const overAllocQuery = useQuery({
    queryKey: queryKeys.allOverAllocations(region),
    queryFn: () => listAllOverAllocations(region),
  });

  const cognitoUsersQuery = useQuery({
    queryKey: queryKeys.cognitoUsers,
    queryFn: listCognitoUsers,
    enabled: AUTH_MODE === 'cognito',
  });

  const auditsQuery = useQuery({
    queryKey: queryKeys.audits,
    queryFn: () => listRecentAudits(20),
  });

  const centers = centersQuery.data?.centers ?? [];
  const shelters = sheltersQuery.data?.shelters ?? [];
  const shelterById = new Map(shelters.map((s) => [s.shelterId, s]));
  const cognitoUsers = cognitoUsersQuery.data?.users ?? [];
  const centerManagerUsers = cognitoUsers.filter((u) =>
    u.groups.includes('CENTER_MANAGER'),
  );
  const shelterCoordinatorUsers = cognitoUsers.filter((u) =>
    u.groups.includes('SHELTER_COORDINATOR'),
  );
  const activeCenterId = selectedCenterId || centers[0]?.centerId || '';
  const activeShelterId = selectedShelterId || shelters[0]?.shelterId || '';

  const inventoryQueries = useQueries({
    queries: centers.map((c) => ({
      queryKey: queryKeys.centerInventory(c.centerId),
      queryFn: () => listCenterInventory(c.centerId),
    })),
  });

  const selectedShelterQuery = useQuery({
    queryKey: queryKeys.shelterDetail(activeShelterId),
    queryFn: () => getShelterDetails(activeShelterId),
    enabled: Boolean(activeShelterId),
  });

  const allInventory = inventoryQueries.flatMap((q) => q.data?.inventory ?? []);
  const totals = allInventory.reduce(
    (acc, row) => ({
      totalReceived: acc.totalReceived + row.totalReceived,
      availableQty: acc.availableQty + row.availableQty,
      reservedQty: acc.reservedQty + row.reservedQty,
      inTransitQty: acc.inTransitQty + row.inTransitQty,
      distributedQty: acc.distributedQty + row.distributedQty,
    }),
    {
      totalReceived: 0,
      availableQty: 0,
      reservedQty: 0,
      inTransitQty: 0,
      distributedQty: 0,
    },
  );

  const createCenterMutation = useMutation({
    mutationFn: () =>
      createCenter({
        name: centerName.trim(),
        address: centerAddress.trim(),
        region,
        latitude: Number(centerLat),
        longitude: Number(centerLng),
        managerIds: centerManagers
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    onSuccess: async (res) => {
      setCenterName('');
      setCenterAddress('');
      setSelectedCenterId(res.center.centerId);
      setActionFeedback(`Registered collection center "${res.center.name}".`);
      await queryClient.invalidateQueries({ queryKey: queryKeys.centers(region) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.audits });
    },
    onError: (err) => {
      setActionFeedback(err instanceof ApiError ? err.message : 'Failed to register center');
    },
  });

  const createShelterMutation = useMutation({
    mutationFn: () =>
      createShelter({
        name: shelterName.trim(),
        address: shelterAddress.trim(),
        region,
        latitude: Number(shelterLat),
        longitude: Number(shelterLng),
        priority: Number(shelterPriority),
        coordinatorIds: shelterCoordinators
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    onSuccess: async (res) => {
      setShelterName('');
      setShelterAddress('');
      setSelectedShelterId(res.shelter.shelterId);
      setActionFeedback(`Registered shelter "${res.shelter.name}".`);
      await queryClient.invalidateQueries({ queryKey: queryKeys.shelters(region) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.audits });
    },
    onError: (err) => {
      setActionFeedback(err instanceof ApiError ? err.message : 'Failed to register shelter');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (pickupId: string) =>
      cancelPickup(pickupId, 'Cancelled by administrator'),
    onSuccess: async (res) => {
      setActionFeedback(`Cancelled pickup ${res.pickup.pickupId.slice(0, 8)} and released stock.`);
      await queryClient.invalidateQueries();
    },
    onError: (err) => {
      setActionFeedback(err instanceof ApiError ? err.message : 'Cancellation failed');
    },
  });

  const reassignMutation = useMutation({
    mutationFn: ({ pickupId, targetShelterId }: { pickupId: string; targetShelterId: string }) =>
      reassignPickup(pickupId, targetShelterId),
    onSuccess: async (res) => {
      setActionFeedback(
        `Reassigned pickup ${res.pickup.pickupId.slice(0, 8)} to shelter ${res.pickup.shelterId.slice(0, 8)}.`,
      );
      await queryClient.invalidateQueries();
    },
    onError: (err) => {
      setActionFeedback(err instanceof ApiError ? err.message : 'Reassignment failed');
    },
  });

  const overAllocations = overAllocQuery.data?.overAllocatedDemands ?? [];
  const shelterPickups = selectedShelterQuery.data?.pickups ?? [];
  const audits = auditsQuery.data?.audits ?? [];
  const activeCenter = centers.find((c) => c.centerId === activeCenterId);

  function submitCenter(e: FormEvent) {
    e.preventDefault();
    setActionFeedback(null);
    createCenterMutation.mutate();
  }

  function submitShelter(e: FormEvent) {
    e.preventDefault();
    setActionFeedback(null);
    createShelterMutation.mutate();
  }

  return (
    <div className="stack-lg">
      <div className="dashboard-toolbar">
        <div>
          <h1>Operations Command</h1>
          <p className="muted-text">
            Coordinate regional winter stock, approve dispatch matches, and balance shelter needs.
          </p>
        </div>
        <label className="field compact-field">
          <span>Region</span>
          <input value={region} onChange={(e) => setRegion(e.target.value)} />
        </label>
      </div>

      {actionFeedback && <p className="feedback-banner">{actionFeedback}</p>}

      <div className="metrics-grid">
        <MetricCard
          label="Total Received"
          value={totals.totalReceived}
          icon={<Package size={16} aria-hidden="true" />}
        />
        <MetricCard
          label="Available Stock"
          value={totals.availableQty}
          tone="success"
        />
        <MetricCard
          label="Reserved / In Transit"
          value={`${totals.reservedQty} / ${totals.inTransitQty}`}
          tone="warning"
        />
        <MetricCard
          label="Distributed"
          value={totals.distributedQty}
          tone="success"
        />
        <MetricCard
          label="Over-Allocation Alerts"
          value={overAllocations.length}
          tone={overAllocations.length > 0 ? 'danger' : 'default'}
          icon={<AlertTriangle size={16} aria-hidden="true" />}
        />
      </div>

      {overAllocations.length > 0 && (
        <section className="card alert-card" role="alert">
          <div className="card-title-row">
            <AlertTriangle size={18} aria-hidden="true" />
            <h2>Over-Allocation Alerts ({overAllocations.length})</h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Shelter</th>
                  <th>Item</th>
                  <th>Requested</th>
                  <th>Allocated</th>
                  <th>Fulfilled</th>
                  <th>Excess</th>
                  <th>Inspect</th>
                </tr>
              </thead>
              <tbody>
                {overAllocations.map((d) => (
                  <tr key={`${d.shelterId}-${d.itemType}`}>
                    <td>
                      <strong>{shelterById.get(d.shelterId)?.name ?? d.shelterId.slice(0, 8)}</strong>
                    </td>
                    <td>{d.itemType}</td>
                    <td>{d.requestedQty}</td>
                    <td>{d.allocatedQty}</td>
                    <td>{d.fulfilledQty}</td>
                    <td>
                      <strong>{d.overAllocatedQty}</strong>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="refresh-button"
                        onClick={() => setSelectedShelterId(d.shelterId)}
                      >
                        View Pickups
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <AllocationSuggestionsPanel region={region} />

      <ReallocationRecommendationsPanel region={region} />

      <AnalyticsPanel region={region} centers={centers} shelters={shelters} />

      <div className="two-col-grid">
        <section className="card">
          <div className="card-title-row">
            <Building2 size={18} aria-hidden="true" />
            <h2>Register Collection Center</h2>
          </div>
          <form onSubmit={submitCenter} className="stack-sm">
            <label className="field">
              <span>Center Name</span>
              <input
                required
                placeholder="Central Relief Hub"
                value={centerName}
                onChange={(e) => setCenterName(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Address</span>
              <input
                required
                placeholder="10 Relief Road"
                value={centerAddress}
                onChange={(e) => setCenterAddress(e.target.value)}
              />
            </label>
            <LocationPickerMap
              latitude={Number(centerLat)}
              longitude={Number(centerLng)}
              pinColor="#232F3E"
              label="Drag hub pin or click map to auto-fill coordinates"
              onChange={(nextLat, nextLng) => {
                setCenterLat(String(nextLat));
                setCenterLng(String(nextLng));
              }}
            />
            <div className="form-grid">
              <label className="field">
                <span>Latitude</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={centerLat}
                  onChange={(e) => setCenterLat(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Longitude</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={centerLng}
                  onChange={(e) => setCenterLng(e.target.value)}
                />
              </label>
            </div>
            <label className="field">
              <span>Assigned Managers</span>
              <input
                placeholder="Select below or enter user IDs (comma-separated)"
                value={centerManagers}
                onChange={(e) => setCenterManagers(e.target.value)}
              />
            </label>
            {centerManagerUsers.length > 0 && (
              <div className="inline-controls">
                {centerManagerUsers.map((u) => {
                  const uid = u.sub ?? u.username;
                  return (
                    <button
                      key={uid}
                      type="button"
                      className="refresh-button"
                      onClick={() =>
                        setCenterManagers((prev) =>
                          prev
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean)
                            .includes(uid)
                            ? prev
                            : [...prev.split(',').map((s) => s.trim()).filter(Boolean), uid].join(', '),
                        )
                      }
                    >
                      + {u.email ?? uid.slice(0, 8)}
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="submit"
              className="primary-button"
              disabled={createCenterMutation.isPending}
            >
              {createCenterMutation.isPending ? 'Creating...' : 'Create Center'}
            </button>
          </form>
        </section>

        <section className="card">
          <div className="card-title-row">
            <Home size={18} aria-hidden="true" />
            <h2>Register Shelter</h2>
          </div>
          <form onSubmit={submitShelter} className="stack-sm">
            <label className="field">
              <span>Shelter Name</span>
              <input
                required
                placeholder="North Winter Shelter"
                value={shelterName}
                onChange={(e) => setShelterName(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Address</span>
              <input
                required
                placeholder="22 Shelter Lane"
                value={shelterAddress}
                onChange={(e) => setShelterAddress(e.target.value)}
              />
            </label>
            <LocationPickerMap
              latitude={Number(shelterLat)}
              longitude={Number(shelterLng)}
              pinColor="#FF9900"
              label="Drag shelter pin or click map to auto-fill coordinates"
              onChange={(nextLat, nextLng) => {
                setShelterLat(String(nextLat));
                setShelterLng(String(nextLng));
              }}
            />
            <div className="form-grid">
              <label className="field">
                <span>Latitude</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={shelterLat}
                  onChange={(e) => setShelterLat(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Longitude</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={shelterLng}
                  onChange={(e) => setShelterLng(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Priority (1=Urgent)</span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  required
                  value={shelterPriority}
                  onChange={(e) => setShelterPriority(e.target.value)}
                />
              </label>
            </div>
            <label className="field">
              <span>Assigned Coordinators</span>
              <input
                placeholder="Select below or enter user IDs (comma-separated)"
                value={shelterCoordinators}
                onChange={(e) => setShelterCoordinators(e.target.value)}
              />
            </label>
            {shelterCoordinatorUsers.length > 0 && (
              <div className="inline-controls">
                {shelterCoordinatorUsers.map((u) => {
                  const uid = u.sub ?? u.username;
                  return (
                    <button
                      key={uid}
                      type="button"
                      className="refresh-button"
                      onClick={() =>
                        setShelterCoordinators((prev) =>
                          prev
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean)
                            .includes(uid)
                            ? prev
                            : [...prev.split(',').map((s) => s.trim()).filter(Boolean), uid].join(', '),
                        )
                      }
                    >
                      + {u.email ?? uid.slice(0, 8)}
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="submit"
              className="primary-button"
              disabled={createShelterMutation.isPending}
            >
              {createShelterMutation.isPending ? 'Creating...' : 'Create Shelter'}
            </button>
          </form>
        </section>
      </div>

      {centers.length > 0 && activeCenter && (
        <div className="stack-sm">
          <div className="selector-row">
            <label className="field compact-field">
              <span>Inspect Center Inventory</span>
              <select
                value={activeCenterId}
                onChange={(e) => setSelectedCenterId(e.target.value)}
              >
                {centers.map((c) => (
                  <option key={c.centerId} value={c.centerId}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <InventoryPanel
            centerId={activeCenter.centerId}
            centerName={activeCenter.name}
            canMutate
          />
        </div>
      )}

      {shelters.length > 0 && (
        <section className="card">
          <div className="card-header">
            <h2>Pickup Monitoring &amp; Reassignment</h2>
            <label className="field compact-field">
              <span>Shelter</span>
              <select
                value={activeShelterId}
                onChange={(e) => setSelectedShelterId(e.target.value)}
              >
                {shelters.map((s) => (
                  <option key={s.shelterId} value={s.shelterId}>
                    {s.name} (P{s.priority})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {shelterPickups.length === 0 ? (
            <p className="muted-text">No pickups for the selected shelter yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Pickup</th>
                    <th>Item &amp; Qty</th>
                    <th>Status</th>
                    <th>Volunteer</th>
                    <th>Evidence</th>
                    <th>Admin Exception Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {shelterPickups.map((p) => {
                    const canModify = p.status === 'OPEN' || p.status === 'CLAIMED';
                    const otherShelters = shelters.filter((s) => s.shelterId !== p.shelterId);
                    const targetValue =
                      reassignTargetByPickup[p.pickupId] ?? otherShelters[0]?.shelterId ?? '';

                    return (
                      <tr key={p.pickupId}>
                        <td>
                          <code>{p.pickupId.slice(0, 8)}</code>
                        </td>
                        <td>
                          {p.quantity} {p.itemType}
                        </td>
                        <td>
                          <StatusBadge status={p.status} />
                        </td>
                        <td>{p.volunteerId ?? 'Unassigned'}</td>
                        <td>
                          {p.evidence ? (
                            <button
                              type="button"
                              className="refresh-button"
                              onClick={() =>
                                void getEvidenceViewUrl(p.pickupId)
                                  .then((res) => window.open(res.viewUrl, '_blank', 'noopener,noreferrer'))
                                  .catch((err) =>
                                    setActionFeedback(
                                      err instanceof Error ? err.message : 'Unable to open proof',
                                    ),
                                  )
                              }
                            >
                              View Proof
                            </button>
                          ) : (
                            <span className="muted-text">—</span>
                          )}
                        </td>
                        <td>
                          {canModify ? (
                            <div className="inline-controls">
                              {otherShelters.length > 0 && (
                                <>
                                  <select
                                    aria-label="Target shelter"
                                    value={targetValue}
                                    onChange={(e) =>
                                      setReassignTargetByPickup((prev) => ({
                                        ...prev,
                                        [p.pickupId]: e.target.value,
                                      }))
                                    }
                                  >
                                    {otherShelters.map((s) => (
                                      <option key={s.shelterId} value={s.shelterId}>
                                        {s.name}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    className="refresh-button"
                                    disabled={!targetValue || reassignMutation.isPending}
                                    onClick={() =>
                                      reassignMutation.mutate({
                                        pickupId: p.pickupId,
                                        targetShelterId: targetValue,
                                      })
                                    }
                                  >
                                    <Shuffle size={14} aria-hidden="true" />
                                    <span>Reassign</span>
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                className="danger-button"
                                disabled={cancelMutation.isPending}
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `Cancel pickup ${p.pickupId.slice(0, 8)} (${p.quantity} ${p.itemType}) and release reserved stock?`,
                                    )
                                  ) {
                                    cancelMutation.mutate(p.pickupId);
                                  }
                                }}
                              >
                                <XCircle size={14} aria-hidden="true" />
                                <span>Cancel</span>
                              </button>
                            </div>
                          ) : (
                            <span className="muted-text">Preserved ({p.status})</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <UserManagementPanel />

      <section className="card">
        <div className="card-header">
          <div className="card-title-row">
            <ClipboardList size={18} aria-hidden="true" />
            <h2>Recent Activity</h2>
          </div>
          <button
            type="button"
            className="refresh-button"
            onClick={() => void auditsQuery.refetch()}
            disabled={auditsQuery.isFetching}
          >
            <RefreshCw
              size={14}
              className={auditsQuery.isFetching ? 'spin' : undefined}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>

        {audits.length === 0 ? (
          <p className="muted-text">No recent activity recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Event</th>
                  <th>Category</th>
                  <th>Role</th>
                </tr>
              </thead>
              <tbody>
                {audits.map((a) => (
                  <tr key={`${a.pk}-${a.sk}`}>
                    <td>{new Date(a.createdAt).toLocaleString()}</td>
                    <td>
                      <strong>{(a.action ?? 'UPDATE').replace(/_/g, ' ')}</strong>
                    </td>
                    <td>{(a.entityType ?? 'SYSTEM').replace(/_/g, ' ')}</td>
                    <td>{a.actorRole ?? 'System'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
