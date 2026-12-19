import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  ClipboardList,
  Compass,
  Eye,
  Home,
  Package,
  RefreshCw,
  Search,
  Shuffle,
  Truck,
  Users,
  XCircle,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ConfirmModal } from '../../components/ConfirmModal';
import { EmptyState, ErrorState, SkeletonMetrics, SkeletonRows } from '../../components/FeedbackStates';
import { LocationPickerMap } from '../../components/LocationPickerMap';
import { MetricCard } from '../../components/MetricCard';
import { ProofLightboxModal, type ProofLightboxState } from '../../components/ProofLightboxModal';
import { StatusBadge } from '../../components/StatusBadge';
import { useToast } from '../../components/ToastContext';
import { UserAvatar } from '../../components/UserAvatar';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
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

type AdminTab = 'overview' | 'allocations' | 'centers' | 'pickups' | 'users' | 'audit';

export function AdminDashboard() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [regionInput, setRegionInput] = useState('default');
  const region = useDebouncedValue(regionInput.trim() || 'default', 300);

  const [selectedCenterId, setSelectedCenterId] = useState('');
  const [selectedShelterId, setSelectedShelterId] = useState('');
  const [reassignTargetByPickup, setReassignTargetByPickup] = useState<Record<string, string>>({});
  const [pickupStatusFilter, setPickupStatusFilter] = useState<string>('ALL');
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [proofView, setProofView] = useState<ProofLightboxState | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditLimit, setAuditLimit] = useState(50);

  // Register Center form state
  const [centerName, setCenterName] = useState('');
  const [centerAddress, setCenterAddress] = useState('');
  const [centerLat, setCenterLat] = useState('28.6139');
  const [centerLng, setCenterLng] = useState('77.2090');
  const [centerManagers, setCenterManagers] = useState(AUTH_MODE === 'cognito' ? '' : 'mgr-1');

  // Register Shelter form state
  const [shelterName, setShelterName] = useState('');
  const [shelterAddress, setShelterAddress] = useState('');
  const [shelterLat, setShelterLat] = useState('28.6350');
  const [shelterLng, setShelterLng] = useState('77.2250');
  const [shelterPriority, setShelterPriority] = useState('1');
  const [shelterCoordinators, setShelterCoordinators] = useState(
    AUTH_MODE === 'cognito' ? '' : 'coord-1',
  );

  function handleRegionChange(nextRegion: string) {
    setRegionInput(nextRegion);
    setSelectedCenterId('');
    setSelectedShelterId('');
  }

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
    queryKey: [...queryKeys.audits, auditLimit],
    queryFn: () => listRecentAudits(auditLimit),
  });

  const centers = centersQuery.data?.centers ?? [];
  const shelters = sheltersQuery.data?.shelters ?? [];
  const shelterById = new Map(shelters.map((s) => [s.shelterId, s]));
  const cognitoUsers = cognitoUsersQuery.data?.users ?? [];
  const centerManagerUsers = cognitoUsers.filter((u) => u.groups.includes('CENTER_MANAGER'));
  const shelterCoordinatorUsers = cognitoUsers.filter((u) =>
    u.groups.includes('SHELTER_COORDINATOR'),
  );
  const activeCenterId =
    centers.some((c) => c.centerId === selectedCenterId)
      ? selectedCenterId
      : (centers[0]?.centerId ?? '');
  const activeShelterId =
    shelters.some((s) => s.shelterId === selectedShelterId)
      ? selectedShelterId
      : (shelters[0]?.shelterId ?? '');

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
      pushToast({
        tone: 'success',
        title: 'Collection Center Registered',
        message: `"${res.center.name}" is ready to receive donations.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.centers(region) }),
        queryClient.invalidateQueries({ queryKey: ['allocations'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.audits }),
      ]);
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Could not register center',
        message: err instanceof ApiError ? err.message : 'Please verify your inputs.',
      });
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
      pushToast({
        tone: 'success',
        title: 'Shelter Registered',
        message: `"${res.shelter.name}" (P${res.shelter.priority}) added to region ${region}.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.shelters(region) }),
        queryClient.invalidateQueries({ queryKey: ['allocations'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.audits }),
      ]);
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Could not register shelter',
        message: err instanceof ApiError ? err.message : 'Please verify your inputs.',
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({ pickupId, reason }: { pickupId: string; reason: string }) =>
      cancelPickup(pickupId, reason || 'Cancelled by administrator'),
    onSuccess: async (res) => {
      setCancelTargetId(null);
      pushToast({
        tone: 'success',
        title: 'Pickup Cancelled',
        message: `Cancelled ${res.pickup.pickupId.slice(0, 8)} and atomically released reserved stock.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pickups'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['shelters'] }),
        queryClient.invalidateQueries({ queryKey: ['over-allocations'] }),
        queryClient.invalidateQueries({ queryKey: ['allocations'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
        queryClient.invalidateQueries({ queryKey: queryKeys.audits }),
      ]);
    },
    onError: (err) => {
      setCancelTargetId(null);
      pushToast({
        tone: 'error',
        title: 'Cancellation failed',
        message: err instanceof ApiError ? err.message : 'Pickup could not be cancelled.',
      });
    },
  });

  const reassignMutation = useMutation({
    mutationFn: ({ pickupId, targetShelterId }: { pickupId: string; targetShelterId: string }) =>
      reassignPickup(pickupId, targetShelterId),
    onSuccess: async (res) => {
      const targetName =
        shelterById.get(res.pickup.shelterId)?.name ?? res.pickup.shelterId.slice(0, 8);
      pushToast({
        tone: 'success',
        title: 'Pickup Reassigned',
        message: `Moved pickup ${res.pickup.pickupId.slice(0, 8)} to ${targetName}.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pickups'] }),
        queryClient.invalidateQueries({ queryKey: ['shelters'] }),
        queryClient.invalidateQueries({ queryKey: ['over-allocations'] }),
        queryClient.invalidateQueries({ queryKey: ['allocations'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
        queryClient.invalidateQueries({ queryKey: queryKeys.audits }),
      ]);
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: 'Reassignment failed',
        message: err instanceof ApiError ? err.message : 'Could not reassign pickup.',
      });
    },
  });

  async function openProofLightbox(pickupId: string, contentType: string, sizeBytes?: number, note?: string) {
    try {
      const res = await getEvidenceViewUrl(pickupId);
      setProofView({ pickupId, viewUrl: res.viewUrl, contentType, sizeBytes, note });
    } catch (err) {
      pushToast({
        tone: 'error',
        title: 'Unable to open proof',
        message: err instanceof ApiError ? err.message : 'Please try again.',
      });
    }
  }

  const overAllocations = overAllocQuery.data?.overAllocatedDemands ?? [];
  const shelterPickups = selectedShelterQuery.data?.pickups ?? [];
  const filteredPickups =
    pickupStatusFilter === 'ALL'
      ? shelterPickups
      : shelterPickups.filter((p) => p.status === pickupStatusFilter);
  const audits = auditsQuery.data?.audits ?? [];
  const filteredAudits = auditSearch.trim()
    ? audits.filter((a) => {
      const q = auditSearch.toLowerCase();
      return (
        (a.action ?? '').toLowerCase().includes(q) ||
        (a.entityType ?? '').toLowerCase().includes(q) ||
        (a.entityId ?? '').toLowerCase().includes(q) ||
        (a.actorId ?? '').toLowerCase().includes(q)
      );
      })
    : audits;

  const activeCenter = centers.find((c) => c.centerId === activeCenterId);
  const loadingInitial =
    centersQuery.isLoading ||
    sheltersQuery.isLoading ||
    inventoryQueries.some((q) => q.isLoading);

  function submitCenter(e: FormEvent) {
    e.preventDefault();
    createCenterMutation.mutate();
  }

  function submitShelter(e: FormEvent) {
    e.preventDefault();
    createShelterMutation.mutate();
  }

  function refreshAll() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.centers(region) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.shelters(region) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.allOverAllocations(region) });
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    void queryClient.invalidateQueries({ queryKey: ['allocations'] });
    void queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.audits });
    pushToast({ tone: 'info', message: `Refreshed region "${region}".` });
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof BarChart3; badge?: number; tone?: string }> = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    {
      id: 'allocations',
      label: 'Allocations',
      icon: Compass,
      badge: overAllocations.length > 0 ? overAllocations.length : undefined,
      tone: 'danger',
    },
    { id: 'centers', label: 'Centers & Stock', icon: Building2, badge: centers.length || undefined },
    { id: 'pickups', label: 'Pickups', icon: Truck },
    {
      id: 'users',
      label: 'Team & Roles',
      icon: Users,
      badge: AUTH_MODE === 'cognito' && cognitoUsers.length ? cognitoUsers.length : undefined,
    },
    { id: 'audit', label: 'Audit Log', icon: ClipboardList },
  ];

  return (
    <div className="stack-lg">
      {/* Command Header */}
      <div className="dashboard-toolbar">
        <div>
          <h1 className="ts-title">Operations command</h1>
          <p className="muted-text">
            Monitor winter stock, approve Haversine allocations, resolve over-allocations, and
            audit every state transition.
          </p>
        </div>
        <div className="inline-controls">
          <label className="field compact-field">
            <span>Region</span>
            <input
              value={regionInput}
              placeholder="default"
              onChange={(e) => handleRegionChange(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="refresh-button toolbar-refresh-btn"
            onClick={refreshAll}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>Sync All</span>
          </button>
        </div>
      </div>

      {/* Tab Bar */}
      <div className="tab-bar" role="tablist" aria-label="Admin workspace sections">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`tab-btn ${active ? 'tab-btn-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span className={`tab-badge ${tab.tone === 'danger' ? 'tab-badge-danger' : ''}`}>
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {(centersQuery.isError || sheltersQuery.isError) && (
        <ErrorState
          title="Unable to load regional hubs or shelters"
          message="Check network connectivity or try syncing again."
          onRetry={refreshAll}
        />
      )}

      {/* TAB: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="stack-lg tab-panel">
          {loadingInitial ? (
            <SkeletonMetrics count={5} />
          ) : (
            <div className="metrics-grid tabular-nums">
              <MetricCard
                label="Total Received"
                value={totals.totalReceived}
                hint={`${centers.length} active hub(s)`}
                icon={<Package size={16} aria-hidden="true" />}
              />
              <MetricCard
                label="Available Stock"
                value={totals.availableQty}
                hint="Ready to allocate"
                tone="success"
              />
              <MetricCard
                label="Reserved / In Transit"
                value={`${totals.reservedQty} / ${totals.inTransitQty}`}
                hint="Committed bundles"
                tone="warning"
              />
              <MetricCard
                label="Distributed"
                value={totals.distributedQty}
                hint={`${shelters.length} shelter(s)`}
                tone="success"
              />
              <MetricCard
                label="Over-Allocation Alerts"
                value={overAllocations.length}
                hint={overAllocations.length > 0 ? 'Action required' : 'All shelters balanced'}
                tone={overAllocations.length > 0 ? 'danger' : 'default'}
                icon={<AlertTriangle size={16} aria-hidden="true" />}
              />
            </div>
          )}

          {overAllocations.length > 0 && (
            <section className="card alert-card" role="alert">
              <div className="card-header" style={{ marginBottom: 0 }}>
                <div className="card-title-row">
                  <AlertTriangle size={18} aria-hidden="true" />
                  <strong>
                    {overAllocations.length} over-allocation alert(s) require admin review
                  </strong>
                </div>
                <button
                  type="button"
                  className="danger-solid-button"
                  onClick={() => setActiveTab('allocations')}
                >
                  Open Reallocation
                </button>
              </div>
            </section>
          )}

          <AnalyticsPanel region={region} centers={centers} shelters={shelters} />
        </div>
      )}

      {/* TAB: ALLOCATIONS & REALLOCATION */}
      {activeTab === 'allocations' && (
        <div className="stack-lg tab-panel">
          {overAllocations.length > 0 && (
            <section className="card alert-card" role="alert">
              <div className="card-title-row">
                <AlertTriangle size={18} aria-hidden="true" />
                <h2>Over-Allocation Alerts ({overAllocations.length})</h2>
              </div>
              <div className="table-wrap">
                <table className="data-table tabular-nums">
                  <thead>
                    <tr>
                      <th scope="col">Shelter</th>
                      <th scope="col">Item</th>
                      <th scope="col">Requested</th>
                      <th scope="col">Allocated</th>
                      <th scope="col">Fulfilled</th>
                      <th scope="col">Excess</th>
                      <th scope="col">Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overAllocations.map((d) => (
                      <tr key={`${d.shelterId}-${d.itemType}`}>
                        <td>
                          <strong>
                            {shelterById.get(d.shelterId)?.name ?? d.shelterId.slice(0, 8)}
                          </strong>
                        </td>
                        <td>{d.itemType}</td>
                        <td>{d.requestedQty}</td>
                        <td>{d.allocatedQty}</td>
                        <td>{d.fulfilledQty}</td>
                        <td>
                          <strong className="text-danger">{d.overAllocatedQty}</strong>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="refresh-button"
                            onClick={() => {
                              setSelectedShelterId(d.shelterId);
                              setActiveTab('pickups');
                            }}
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

          <ReallocationRecommendationsPanel region={region} />
          <AllocationSuggestionsPanel region={region} />
        </div>
      )}

      {/* TAB: CENTERS, SHELTERS & INVENTORY */}
      {activeTab === 'centers' && (
        <div className="stack-lg tab-panel">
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
                        {c.name} ({c.address})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <InventoryPanel
                key={activeCenter.centerId}
                centerId={activeCenter.centerId}
                centerName={activeCenter.name}
                canMutate
              />
            </div>
          )}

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
                    minLength={2}
                    placeholder="Central Relief Hub"
                    value={centerName}
                    onChange={(e) => setCenterName(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Address</span>
                  <input
                    required
                    minLength={3}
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
                      min={-90}
                      max={90}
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
                      min={-180}
                      max={180}
                      required
                      value={centerLng}
                      onChange={(e) => setCenterLng(e.target.value)}
                    />
                  </label>
                </div>
                <label className="field">
                  <span>Assigned Managers</span>
                  <input
                    placeholder="Select below or paste sub ID(s)"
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
                          className="chip-btn"
                          onClick={() =>
                            setCenterManagers((prev) =>
                              prev
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean)
                                .includes(uid)
                                ? prev
                                : [
                                    ...prev
                                      .split(',')
                                      .map((s) => s.trim())
                                      .filter(Boolean),
                                    uid,
                                  ].join(', '),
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
                    minLength={2}
                    placeholder="North Winter Shelter"
                    value={shelterName}
                    onChange={(e) => setShelterName(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Address</span>
                  <input
                    required
                    minLength={3}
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
                      min={-90}
                      max={90}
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
                      min={-180}
                      max={180}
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
                      step={1}
                      required
                      value={shelterPriority}
                      onChange={(e) => setShelterPriority(e.target.value)}
                    />
                  </label>
                </div>
                <label className="field">
                  <span>Assigned Coordinators</span>
                  <input
                    placeholder="Select below or paste sub ID(s)"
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
                          className="chip-btn"
                          onClick={() =>
                            setShelterCoordinators((prev) =>
                              prev
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean)
                                .includes(uid)
                                ? prev
                                : [
                                    ...prev
                                      .split(',')
                                      .map((s) => s.trim())
                                      .filter(Boolean),
                                    uid,
                                  ].join(', '),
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
        </div>
      )}

      {/* TAB: PICKUP MONITORING */}
      {activeTab === 'pickups' && (
        <div className="stack-lg tab-panel">
          <section className="card stack-md">
            <div className="card-header">
              <div className="card-title-row">
                <Truck size={18} aria-hidden="true" />
                <h2>Pickup Monitoring &amp; Reassignment</h2>
              </div>
              {shelters.length > 0 && (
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
              )}
            </div>

            {shelters.length > 0 && (
              <div className="filter-chip-row" role="group" aria-label="Filter pickups by status">
                {(['ALL', 'OPEN', 'CLAIMED', 'COLLECTED', 'DELIVERED', 'CANCELLED'] as const).map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      className={`filter-chip ${pickupStatusFilter === st ? 'filter-chip-active' : ''}`}
                      onClick={() => setPickupStatusFilter(st)}
                    >
                      {st}
                    </button>
                  ),
                )}
              </div>
            )}

            {shelters.length === 0 ? (
              <EmptyState
                icon={<Truck size={26} />}
                title="No shelters registered yet"
                description="Register a shelter in Centers & Stock to start tracking deliveries."
              />
            ) : selectedShelterQuery.isError ? (
              <ErrorState
                title="Unable to load pickups"
                message={
                  selectedShelterQuery.error instanceof Error
                    ? selectedShelterQuery.error.message
                    : undefined
                }
                onRetry={() => void selectedShelterQuery.refetch()}
              />
            ) : selectedShelterQuery.isLoading ? (
              <SkeletonRows rows={3} />
            ) : filteredPickups.length === 0 ? (
              <EmptyState
                icon={<Truck size={26} />}
                title="No matching pickups"
                description="Try selecting a different status filter or shelter."
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Pickup</th>
                      <th scope="col">Bundle</th>
                      <th scope="col">Status</th>
                      <th scope="col">Volunteer</th>
                      <th scope="col">Proof</th>
                      <th scope="col">Exception Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPickups.map((p) => {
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
                            <strong className="tabular-nums">
                              {p.quantity} {p.itemType}
                            </strong>
                          </td>
                          <td>
                            <StatusBadge status={p.status} />
                          </td>
                          <td>
                            {p.volunteerId ? (
                              <span className="actor-chip">
                                <UserAvatar name={p.volunteerId} role="VOLUNTEER" size={22} />
                                <code>{p.volunteerId.slice(0, 10)}…</code>
                              </span>
                            ) : (
                              <span className="muted-text">Unassigned</span>
                            )}
                          </td>
                          <td>
                            {p.evidence ? (
                              <button
                                type="button"
                                className="refresh-button"
                                onClick={() =>
                                  void openProofLightbox(
                                    p.pickupId,
                                    p.evidence!.contentType,
                                    p.evidence!.sizeBytes,
                                    p.evidence!.note,
                                  )
                                }
                              >
                                <Eye size={13} aria-hidden="true" />
                                <span>View</span>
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
                                      aria-label={`Target shelter for pickup ${p.pickupId.slice(0, 8)}`}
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
                                  onClick={() => setCancelTargetId(p.pickupId)}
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
        </div>
      )}

      {/* TAB: USERS */}
      {activeTab === 'users' && (
        <div className="tab-panel">
          <UserManagementPanel />
        </div>
      )}

      {/* TAB: AUDIT LOG */}
      {activeTab === 'audit' && (
        <section className="card stack-md tab-panel">
          <div className="card-header">
            <div className="card-title-row">
              <ClipboardList size={18} aria-hidden="true" />
              <h2>Immutable Operations Audit Log</h2>
            </div>
            <div className="inline-controls">
              <label className="search-input-wrap">
                <Search size={14} aria-hidden="true" />
                <input
                  type="search"
                  placeholder="Filter action, entity, actor..."
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                />
              </label>
              <select
                aria-label="Audit rows limit"
                value={auditLimit}
                onChange={(e) => setAuditLimit(Number(e.target.value))}
              >
                <option value={20}>Last 20</option>
                <option value={50}>Last 50</option>
                <option value={100}>Last 100</option>
              </select>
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
          </div>

          {auditsQuery.isError ? (
            <ErrorState
              title="Unable to load audit log"
              message={auditsQuery.error instanceof Error ? auditsQuery.error.message : undefined}
              onRetry={() => void auditsQuery.refetch()}
            />
          ) : auditsQuery.isLoading ? (
            <SkeletonRows rows={5} />
          ) : filteredAudits.length === 0 ? (
            <EmptyState
              icon={<ClipboardList size={26} />}
              title="No matching audit events"
              description="Every inventory, allocation, demand, and pickup mutation is recorded immutably."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Action</th>
                    <th scope="col">Entity</th>
                    <th scope="col">Actor</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAudits.map((a) => (
                    <tr key={`${a.pk}-${a.sk}`}>
                      <td className="tabular-nums">{new Date(a.createdAt).toLocaleString()}</td>
                      <td>
                        <span className="audit-action-pill">{a.action}</span>
                      </td>
                      <td>
                        {a.entityType} <code>{a.entityId?.slice(0, 14)}</code>
                      </td>
                      <td>
                        <span className="actor-chip">
                          <UserAvatar
                            name={a.actorId ?? 'system'}
                            role={a.actorRole}
                            size={22}
                          />
                          <code>{(a.actorId ?? 'system').slice(0, 12)}</code>{' '}
                          <span className="muted-text">({a.actorRole ?? 'SYSTEM'})</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <ConfirmModal
        open={Boolean(cancelTargetId)}
        title="Cancel Pickup & Release Stock"
        tone="danger"
        confirmLabel="Cancel Pickup"
        isPending={cancelMutation.isPending}
        reasonLabel="Cancellation Reason"
        reasonPlaceholder="e.g., Shelter lowered demand"
        defaultReason="Cancelled by administrator"
        description={
          <>
            This atomically cancels pickup{' '}
            <code>{cancelTargetId ? cancelTargetId.slice(0, 8) : ''}</code> and returns its
            reserved quantity to available hub inventory.
          </>
        }
        onConfirm={(reason) => {
          if (cancelTargetId) cancelMutation.mutate({ pickupId: cancelTargetId, reason });
        }}
        onClose={() => setCancelTargetId(null)}
      />

      <ProofLightboxModal proof={proofView} onClose={() => setProofView(null)} />
    </div>
  );
}
