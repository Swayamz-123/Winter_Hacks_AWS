import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  ClipboardList,
  Compass,
  Eye,
  Home,
  MapPin,
  Package,
  RefreshCw,
  Search,
  Shuffle,
  Truck,
  XCircle,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ConfirmModal } from '../../components/ConfirmModal';
import { EmptyState, ErrorState, SkeletonMetrics, SkeletonRows } from '../../components/FeedbackStates';
import { LocationPickerMap } from '../../components/LocationPickerMap';
import { MetricCard } from '../../components/MetricCard';
import { NetworkOverviewMap } from '../../components/NetworkOverviewMap';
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
import { fetchAdminAnalytics } from '../analytics/analyticsService';
import { AUTH_MODE, listCognitoUsers } from '../auth/authService';
import { UserManagementPanel } from '../auth/UserManagementPanel';
import { createCenter, listCenters } from '../centers/centerService';
import { InventoryPanel } from '../inventory/InventoryPanel';
import { listCenterInventory } from '../inventory/inventoryService';
import {
  cancelPickup,
  getEvidenceViewUrl,
  listOpenPickups,
  listRecentAudits,
  reassignPickup,
} from '../pickups/pickupService';
import {
  createShelter,
  getShelterDetails,
  listAllOverAllocations,
  listShelters,
} from '../shelters/shelterService';

type AdminTab = 'overview' | 'allocations' | 'network' | 'team' | 'activity';

const VALID_TABS = new Set<AdminTab>(['overview', 'allocations', 'network', 'team', 'activity']);

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function AdminDashboard() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab') as AdminTab | null;
  const activeTab: AdminTab = rawTab && VALID_TABS.has(rawTab) ? rawTab : 'overview';

  function setActiveTab(next: AdminTab) {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set('tab', next);
        return params;
      },
      { replace: false },
    );
  }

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

  const openPickupsQuery = useQuery({
    queryKey: queryKeys.openPickups({ region, sortBy: 'urgency' }),
    queryFn: () => listOpenPickups({ region, sortBy: 'urgency' }),
    refetchInterval: 20_000,
  });

  const overviewAnalyticsQuery = useQuery({
    queryKey: queryKeys.analytics({ region }),
    queryFn: () => fetchAdminAnalytics({ region }),
    refetchInterval: 20_000,
  });

  const cognitoUsersQuery = useQuery({
    queryKey: queryKeys.cognitoUsers,
    queryFn: listCognitoUsers,
    enabled: AUTH_MODE === 'cognito',
  });

  const auditsQuery = useQuery({
    queryKey: [...queryKeys.audits, auditLimit],
    queryFn: () => listRecentAudits(auditLimit),
    refetchInterval: 20_000,
  });

  const centers = centersQuery.data?.centers ?? [];
  const shelters = sheltersQuery.data?.shelters ?? [];
  const openPickups = openPickupsQuery.data?.pickups ?? [];
  const shelterById = new Map(shelters.map((s) => [s.shelterId, s]));
  const cognitoUsers = cognitoUsersQuery.data?.users ?? [];
  const centerManagerUsers = cognitoUsers.filter((u) => u.groups.includes('CENTER_MANAGER'));
  const shelterCoordinatorUsers = cognitoUsers.filter((u) =>
    u.groups.includes('SHELTER_COORDINATOR'),
  );

  const activeCenterId = centers.some((c) => c.centerId === selectedCenterId)
    ? selectedCenterId
    : (centers[0]?.centerId ?? '');
  const activeShelterId = shelters.some((s) => s.shelterId === selectedShelterId)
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

  const availableByCenter = new Map<string, number>();
  centers.forEach((c, idx) => {
    const rows = inventoryQueries[idx]?.data?.inventory ?? [];
    availableByCenter.set(
      c.centerId,
      rows.reduce((sum, r) => sum + r.availableQty, 0),
    );
  });

  const allInventory = inventoryQueries.flatMap((q) => q.data?.inventory ?? []);
  const totalAvailable = allInventory.reduce((s, r) => s + r.availableQty, 0);
  const lowStockCenters = centers.filter((c) => (availableByCenter.get(c.centerId) ?? 0) < 10);

  const pipeline = overviewAnalyticsQuery.data?.pickupPipeline;
  const openCount = pipeline?.OPEN ?? openPickups.length;
  const activeRunsCount = (pipeline?.CLAIMED ?? 0) + (pipeline?.COLLECTED ?? 0);
  const unmetDemand =
    overviewAnalyticsQuery.data?.shelterBreakdown.reduce(
      (s, sh) => s + Math.max(0, sh.requestedQty - sh.fulfilledQty),
      0,
    ) ?? 0;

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

  async function openProofLightbox(
    pickupId: string,
    contentType: string,
    sizeBytes?: number,
    note?: string,
  ) {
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
    void queryClient.invalidateQueries({ queryKey: ['pickups'] });
    void queryClient.invalidateQueries({ queryKey: ['allocations'] });
    void queryClient.invalidateQueries({ queryKey: ['operations', 'analytics'] });
    void queryClient.invalidateQueries({ queryKey: queryKeys.audits });
    pushToast({ tone: 'info', message: `Synced region "${region}".` });
  }

  const highPriorityUnmet = (overviewAnalyticsQuery.data?.shelterBreakdown ?? []).filter(
    (sh) => sh.priority === 1 && sh.requestedQty > sh.fulfilledQty,
  );

  const pageMeta: Record<AdminTab, { title: string; subtitle: string }> = {
    overview: {
      title: 'Operations overview',
      subtitle: 'Live stock balance, active network map, alerts, and recent activity.',
    },
    allocations: {
      title: 'Allocations & pickups',
      subtitle: 'Approve Haversine matches, resolve over-allocations, and manage active pickups.',
    },
    network: {
      title: 'Centers & shelters',
      subtitle: 'Register collection hubs and shelters, assign owners, and review stock ledgers.',
    },
    team: {
      title: 'Team & access',
      subtitle: 'Manage Cognito user accounts and workspace role assignments.',
    },
    activity: {
      title: 'Activity & audit log',
      subtitle: 'Immutable ledger of inventory, demand, allocation, and delivery events.',
    },
  };

  return (
    <div className="stack-lg">
      <div className="dashboard-toolbar">
        <div>
          <h1 className="page-title">{pageMeta[activeTab].title}</h1>
          <p className="muted-text">{pageMeta[activeTab].subtitle}</p>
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
          <button type="button" className="refresh-button" onClick={refreshAll}>
            <RefreshCw size={14} aria-hidden="true" />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {(centersQuery.isError || sheltersQuery.isError) && (
        <ErrorState
          title="Unable to load regional hubs or shelters"
          message="Check network connectivity or try syncing again."
          onRetry={refreshAll}
        />
      )}

      {/* VIEW: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="stack-lg">
          {loadingInitial ? (
            <SkeletonMetrics count={4} />
          ) : (
            <div className="metrics-grid tabular-nums">
              <MetricCard
                label="Available Stock"
                value={totalAvailable}
                hint={`${centers.length} collection hub(s)`}
                icon={<Package size={15} aria-hidden="true" />}
              />
              <MetricCard
                label="Open Pickups"
                value={openCount}
                hint="Awaiting volunteer claim"
                icon={<MapPin size={15} aria-hidden="true" />}
                tone={openCount > 0 ? 'warning' : 'default'}
              />
              <MetricCard
                label="Active Volunteer Runs"
                value={activeRunsCount}
                hint="Claimed or in transit"
                icon={<Truck size={15} aria-hidden="true" />}
              />
              <MetricCard
                label="Unmet Shelter Demand"
                value={unmetDemand}
                hint={`${shelters.length} shelter(s) tracked`}
                icon={<AlertTriangle size={15} aria-hidden="true" />}
                tone={unmetDemand > 0 ? 'danger' : 'success'}
              />
            </div>
          )}

          {/* Network Map + Needs Attention / Recent Activity */}
          <div className="overview-network-grid">
            <section className="card stack-md">
              <div className="card-header">
                <div className="card-title-row">
                  <Compass size={17} aria-hidden="true" />
                  <h2>Relief network map</h2>
                </div>
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => setActiveTab('network')}
                >
                  <span>Manage network</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
              <NetworkOverviewMap
                centers={centers}
                shelters={shelters}
                openPickups={openPickups}
                availableByCenter={availableByCenter}
              />
            </section>

            <div className="stack-md">
              <section className="card stack-sm">
                <div className="card-header">
                  <h2 className="section-title">Needs attention</h2>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => setActiveTab('allocations')}
                  >
                    <span>Review</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>

                {overAllocations.length === 0 &&
                highPriorityUnmet.length === 0 &&
                lowStockCenters.length === 0 &&
                openPickups.length === 0 ? (
                  <p className="muted-text">All hubs, shelters, and routes are balanced.</p>
                ) : (
                  <div className="attention-list">
                    {overAllocations.length > 0 && (
                      <div className="attention-item">
                        <div className="attention-copy">
                          <strong className="text-danger">
                            {overAllocations.length} over-allocation alert(s)
                          </strong>
                          <span>Shelter demand dropped below committed bundles.</span>
                        </div>
                        <button
                          type="button"
                          className="danger-outline-button"
                          onClick={() => setActiveTab('allocations')}
                        >
                          Resolve
                        </button>
                      </div>
                    )}
                    {highPriorityUnmet.slice(0, 2).map((sh) => (
                      <div key={sh.shelterId} className="attention-item">
                        <div className="attention-copy">
                          <strong>{sh.shelterName} (P1)</strong>
                          <span>
                            {sh.requestedQty - sh.fulfilledQty} units still unmet
                          </span>
                        </div>
                        <button
                          type="button"
                          className="refresh-button"
                          onClick={() => setActiveTab('allocations')}
                        >
                          Match
                        </button>
                      </div>
                    ))}
                    {lowStockCenters.slice(0, 2).map((c) => (
                      <div key={c.centerId} className="attention-item">
                        <div className="attention-copy">
                          <strong>Low stock · {c.name}</strong>
                          <span>{availableByCenter.get(c.centerId) ?? 0} units available</span>
                        </div>
                        <button
                          type="button"
                          className="refresh-button"
                          onClick={() => {
                            setSelectedCenterId(c.centerId);
                            setActiveTab('network');
                          }}
                        >
                          Stock
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="card stack-sm">
                <div className="card-header">
                  <h2 className="section-title">Recent activity</h2>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={() => setActiveTab('activity')}
                  >
                    <span>View all</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>

                {auditsQuery.isLoading ? (
                  <SkeletonRows rows={3} />
                ) : audits.length === 0 ? (
                  <p className="muted-text">No operational events recorded yet.</p>
                ) : (
                  <div className="activity-list">
                    {audits.slice(0, 5).map((ev, idx) => (
                      <div key={`${ev.createdAt}-${ev.entityId}-${idx}`} className="activity-row">
                        <div className="stack-xs">
                          <span style={{ fontWeight: 500 }}>{ev.action}</span>
                          <span className="subtle-label mono">
                            {ev.entityType ?? 'SYSTEM'} · {(ev.entityId ?? '').slice(0, 10)}
                          </span>
                        </div>
                        <span className="activity-time">{formatRelativeTime(ev.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>

          <AnalyticsPanel region={region} centers={centers} shelters={shelters} />
        </div>
      )}

      {/* VIEW: ALLOCATIONS & PICKUPS */}
      {activeTab === 'allocations' && (
        <div className="stack-lg">
          {overAllocations.length > 0 && (
            <section className="card stack-sm" role="alert" style={{ borderColor: '#f2c4c4' }}>
              <div className="card-title-row">
                <AlertTriangle size={17} className="text-danger" aria-hidden="true" />
                <h2>Over-Allocation Alerts ({overAllocations.length})</h2>
              </div>
              <div className="table-wrap">
                <table className="data-table tabular-nums">
                  <thead>
                    <tr>
                      <th scope="col">Shelter</th>
                      <th scope="col">Item</th>
                      <th scope="col">Requested</th>
                      <th scope="col">Committed</th>
                      <th scope="col">Excess</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overAllocations.map((d) => (
                      <tr key={`${d.shelterId}-${d.itemType}`}>
                        <td><strong>{shelterById.get(d.shelterId)?.name ?? d.shelterId.slice(0, 8)}</strong></td>
                        <td><span className="item-category-chip"><span className={`item-dot item-dot-${d.itemType}`} />{d.itemType}</span></td>
                        <td>{d.requestedQty}</td>
                        <td>{d.allocatedQty + d.fulfilledQty}</td>
                        <td className="text-danger"><strong>{d.overAllocatedQty ?? 0}</strong></td>
                        <td>
                          <button
                            type="button"
                            className="refresh-button"
                            onClick={() => setSelectedShelterId(d.shelterId)}
                          >
                            Inspect pickups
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

          {/* Pickup Monitoring & Reassignment */}
          <section className="card stack-md">
            <div className="card-header">
              <div className="card-title-row">
                <Truck size={17} aria-hidden="true" />
                <h2>Pickup monitoring &amp; reassignment</h2>
              </div>
              <div className="inline-controls">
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
                <label className="field compact-field">
                  <span>Status</span>
                  <select
                    value={pickupStatusFilter}
                    onChange={(e) => setPickupStatusFilter(e.target.value)}
                  >
                    <option value="ALL">All statuses</option>
                    <option value="OPEN">OPEN</option>
                    <option value="CLAIMED">CLAIMED</option>
                    <option value="COLLECTED">COLLECTED</option>
                    <option value="DELIVERED">DELIVERED</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>
                </label>
              </div>
            </div>

            {selectedShelterQuery.isLoading ? (
              <SkeletonRows rows={3} />
            ) : filteredPickups.length === 0 ? (
              <EmptyState
                icon={<Truck size={22} />}
                title="No matching pickups"
                description="Select another shelter or clear the status filter to inspect pickup history."
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table tabular-nums">
                  <thead>
                    <tr>
                      <th scope="col">Pickup</th>
                      <th scope="col">Bundle</th>
                      <th scope="col">Volunteer</th>
                      <th scope="col">Status</th>
                      <th scope="col">Proof</th>
                      <th scope="col">Controls</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPickups.map((p) => {
                      const canModify = p.status === 'OPEN' || p.status === 'CLAIMED';
                      const otherShelters = shelters.filter((s) => s.shelterId !== p.shelterId);
                      const chosenTarget =
                        reassignTargetByPickup[p.pickupId] ?? otherShelters[0]?.shelterId ?? '';

                      return (
                        <tr key={p.pickupId}>
                          <td><code>{p.pickupId.slice(0, 8)}</code></td>
                          <td>
                            <span className="item-category-chip">
                              <span className={`item-dot item-dot-${p.itemType}`} />
                              <strong>{p.quantity}</strong> {p.itemType}
                            </span>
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
                              <span className="subtle-label">—</span>
                            )}
                          </td>
                          <td>
                            {canModify ? (
                              <div className="inline-controls">
                                {otherShelters.length > 0 && (
                                  <>
                                    <select
                                      aria-label={`Reassign shelter for pickup ${p.pickupId.slice(0, 8)}`}
                                      value={chosenTarget}
                                      onChange={(e) =>
                                        setReassignTargetByPickup((prev) => ({
                                          ...prev,
                                          [p.pickupId]: e.target.value,
                                        }))
                                      }
                                    >
                                      {otherShelters.map((sh) => (
                                        <option key={sh.shelterId} value={sh.shelterId}>
                                          {sh.name}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      className="refresh-button"
                                      disabled={!chosenTarget || reassignMutation.isPending}
                                      onClick={() =>
                                        reassignMutation.mutate({
                                          pickupId: p.pickupId,
                                          targetShelterId: chosenTarget,
                                        })
                                      }
                                    >
                                      <Shuffle size={13} aria-hidden="true" />
                                      <span>Move</span>
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  className="danger-outline-button"
                                  onClick={() => setCancelTargetId(p.pickupId)}
                                >
                                  <XCircle size={13} aria-hidden="true" />
                                  <span>Cancel</span>
                                </button>
                              </div>
                            ) : (
                              <span className="subtle-label">Locked</span>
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

      {/* VIEW: NETWORK (CENTERS & SHELTERS) */}
      {activeTab === 'network' && (
        <div className="stack-lg">
          <div className="two-col-showcase">
            <section className="card stack-md">
              <div className="card-title-row">
                <Building2 size={17} aria-hidden="true" />
                <h2>Register collection center</h2>
              </div>
              <form onSubmit={submitCenter} className="stack-sm">
                <label className="field">
                  <span>Center name</span>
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
                    placeholder="12 Station Road"
                    value={centerAddress}
                    onChange={(e) => setCenterAddress(e.target.value)}
                  />
                </label>
                <LocationPickerMap
                  latitude={Number(centerLat) || 28.6139}
                  longitude={Number(centerLng) || 77.209}
                  onChange={(lat, lng) => {
                    setCenterLat(lat.toFixed(4));
                    setCenterLng(lng.toFixed(4));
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
                  <span>Assigned managers (comma-separated IDs)</span>
                  <input
                    placeholder="mgr-1 or Cognito sub"
                    value={centerManagers}
                    onChange={(e) => setCenterManagers(e.target.value)}
                  />
                </label>
                {centerManagerUsers.length > 0 && (
                  <div className="quick-pick-row">
                    {centerManagerUsers.map((u) => (
                      <button
                        key={u.username}
                        type="button"
                        className="quick-pick-btn"
                        onClick={() => {
                          const id = u.sub ?? u.username;
                          const list = centerManagers
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean);
                          if (!list.includes(id)) {
                            setCenterManagers([...list, id].join(', '));
                          }
                        }}
                      >
                        + {u.email ?? u.username}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="submit"
                  className="primary-button"
                  disabled={createCenterMutation.isPending}
                >
                  {createCenterMutation.isPending ? 'Registering...' : 'Register center'}
                </button>
              </form>
            </section>

            <section className="card stack-md">
              <div className="card-title-row">
                <Home size={17} aria-hidden="true" />
                <h2>Register shelter</h2>
              </div>
              <form onSubmit={submitShelter} className="stack-sm">
                <label className="field">
                  <span>Shelter name</span>
                  <input
                    required
                    placeholder="North Night Shelter"
                    value={shelterName}
                    onChange={(e) => setShelterName(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Address</span>
                  <input
                    required
                    placeholder="45 Park Avenue"
                    value={shelterAddress}
                    onChange={(e) => setShelterAddress(e.target.value)}
                  />
                </label>
                <LocationPickerMap
                  latitude={Number(shelterLat) || 28.635}
                  longitude={Number(shelterLng) || 77.225}
                  onChange={(lat, lng) => {
                    setShelterLat(lat.toFixed(4));
                    setShelterLng(lng.toFixed(4));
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
                    <span>Priority</span>
                    <select
                      value={shelterPriority}
                      onChange={(e) => setShelterPriority(e.target.value)}
                    >
                      <option value="1">P1 — Critical</option>
                      <option value="2">P2 — High</option>
                      <option value="3">P3 — Standard</option>
                    </select>
                  </label>
                </div>
                <label className="field">
                  <span>Assigned coordinators (comma-separated IDs)</span>
                  <input
                    placeholder="coord-1 or Cognito sub"
                    value={shelterCoordinators}
                    onChange={(e) => setShelterCoordinators(e.target.value)}
                  />
                </label>
                {shelterCoordinatorUsers.length > 0 && (
                  <div className="quick-pick-row">
                    {shelterCoordinatorUsers.map((u) => (
                      <button
                        key={u.username}
                        type="button"
                        className="quick-pick-btn"
                        onClick={() => {
                          const id = u.sub ?? u.username;
                          const list = shelterCoordinators
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean);
                          if (!list.includes(id)) {
                            setShelterCoordinators([...list, id].join(', '));
                          }
                        }}
                      >
                        + {u.email ?? u.username}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="submit"
                  className="primary-button"
                  disabled={createShelterMutation.isPending}
                >
                  {createShelterMutation.isPending ? 'Registering...' : 'Register shelter'}
                </button>
              </form>
            </section>
          </div>

          {centers.length > 0 && (
            <div className="stack-sm">
              <div className="row-between">
                <span className="section-title">Center stock ledger</span>
                <label className="field compact-field">
                  <span>Inspect center</span>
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
              {activeCenter && (
                <InventoryPanel
                  key={activeCenter.centerId}
                  centerId={activeCenter.centerId}
                  centerName={activeCenter.name}
                  canMutate
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW: TEAM */}
      {activeTab === 'team' && <UserManagementPanel />}

      {/* VIEW: ACTIVITY / AUDIT */}
      {activeTab === 'activity' && (
        <section className="card stack-md">
          <div className="card-header">
            <div className="card-title-row">
              <ClipboardList size={17} aria-hidden="true" />
              <h2>Immutable operations audit log</h2>
            </div>
            <div className="inline-controls">
              <div className="password-input-wrap" style={{ minWidth: '220px' }}>
                <input
                  type="search"
                  placeholder="Filter action, entity, or actor..."
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  style={{ paddingLeft: '32px', paddingRight: '10px' }}
                />
                <Search
                  size={14}
                  aria-hidden="true"
                  style={{ position: 'absolute', left: '10px', color: 'var(--ink-tertiary)' }}
                />
              </div>
              <select
                aria-label="Audit row limit"
                value={auditLimit}
                onChange={(e) => setAuditLimit(Number(e.target.value))}
              >
                <option value={25}>Latest 25</option>
                <option value={50}>Latest 50</option>
                <option value={100}>Latest 100</option>
              </select>
            </div>
          </div>

          {auditsQuery.isError ? (
            <ErrorState
              title="Unable to load audit log"
              onRetry={() => void auditsQuery.refetch()}
            />
          ) : auditsQuery.isLoading ? (
            <SkeletonRows rows={5} />
          ) : filteredAudits.length === 0 ? (
            <EmptyState
              icon={<ClipboardList size={22} />}
              title="No matching audit events"
              description="Try clearing the search filter or performing an inventory or pickup action."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table tabular-nums">
                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Action</th>
                    <th scope="col">Entity</th>
                    <th scope="col">Actor</th>
                    <th scope="col">Role</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAudits.map((ev, idx) => (
                    <tr key={`${ev.createdAt}-${ev.entityId}-${idx}`}>
                      <td className="mono">{new Date(ev.createdAt).toLocaleString()}</td>
                      <td><strong>{ev.action}</strong></td>
                      <td className="mono">
                        {ev.entityType ?? 'SYSTEM'} · {(ev.entityId ?? '').slice(0, 12)}
                      </td>
                      <td><code>{(ev.actorId ?? 'system').slice(0, 14)}</code></td>
                      <td><StatusBadge status={ev.actorRole ?? 'SYSTEM'} /></td>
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
        title="Cancel pickup task?"
        description="This releases reserved stock back to available inventory atomically. Collected or delivered pickups cannot be cancelled."
        confirmLabel="Cancel pickup"
        tone="danger"
        reasonLabel="Cancellation reason"
        reasonPlaceholder="e.g., Shelter reduced need"
        isPending={cancelMutation.isPending}
        onClose={() => setCancelTargetId(null)}
        onConfirm={(reason) => {
          if (cancelTargetId) {
            cancelMutation.mutate({ pickupId: cancelTargetId, reason });
          }
        }}
      />

      <ProofLightboxModal proof={proofView} onClose={() => setProofView(null)} />
    </div>
  );
}
